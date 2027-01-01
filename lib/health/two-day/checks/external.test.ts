import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/gmail/client", () => ({
  getProfile: vi.fn(),
  listHistory: vi.fn(),
}));
vi.mock("@/lib/spike/access", () => ({
  forceMailboxRefresh: vi.fn(),
  getMailboxAccess: vi.fn(),
}));
vi.mock("@/lib/supabase/mailboxes", () => ({ listMailboxes: vi.fn() }));
vi.mock("@/lib/supabase/mcp", () => ({ listGrants: vi.fn() }));

import { TokenCipherError } from "@/lib/crypto/token-cipher";
import { getProfile, listHistory } from "@/lib/gmail/client";
import { GmailApiError } from "@/lib/gmail/errors";
import { forceMailboxRefresh, getMailboxAccess } from "@/lib/spike/access";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { listGrants } from "@/lib/supabase/mcp";

import type { CheckContext, CheckOutcome } from "../types";
import { externalChecks } from "./external";

const ORIGIN = "https://app.test";
const context: CheckContext = {
  now: new Date("2026-12-30T12:00:00Z"),
  appOrigin: ORIGIN,
  demoOrigin: "https://demo.test",
  lastRunAt: null,
};
const SECRET = "person@example.com ya29.secret-token";

function run(key: string): Promise<CheckOutcome> {
  return externalChecks.find((entry) => entry.key === key)!.run(context);
}

function mailboxes(...rows: { id: string; status?: string; history_id?: string | null }[]) {
  vi.mocked(listMailboxes).mockResolvedValue(
    rows.map((row) => ({
      status: "active",
      history_id: "100",
      address: "person@example.com",
      ...row,
    })) as never,
  );
}

const page = (count: number, nextPageToken?: string) => ({
  messages: Array.from({ length: count }, (_, i) => ({ id: `${i}`, threadId: "t" })),
  nextPageToken,
});

const gif = () => new Response("GIF89a", { headers: { "content-type": "image/gif" } });

/** A healthy deployment; `override` replaces the answer for one path. */
function server(override: (path: string) => Response | undefined = () => undefined) {
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    void init;
    const path = new URL(input).pathname;
    const custom = override(path);
    if (custom) return custom;
    if (path.startsWith("/api/t/o/")) return gif();
    if (path.startsWith("/.well-known/")) return Response.json({ issuer: ORIGIN });
    if (path.startsWith("/api/")) return new Response(null, { status: 401 });
    if (path === "/dashboard") {
      return new Response(null, {
        status: 307,
        headers: { location: "/login?next=%2Fdashboard" },
      });
    }
    return new Response("ok");
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.mocked(forceMailboxRefresh).mockResolvedValue({} as never);
  vi.mocked(getMailboxAccess).mockResolvedValue({ accessToken: "a" } as never);
  vi.mocked(getProfile).mockResolvedValue({} as never);
  vi.mocked(listHistory).mockResolvedValue(page(0));
  vi.mocked(listGrants).mockResolvedValue([]);
  mailboxes({ id: "m1" });
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("has unique, well-formed keys, all for the app", () => {
  const keys = externalChecks.map((entry) => entry.key);
  expect(new Set(keys).size).toBe(keys.length);
  for (const entry of externalChecks) {
    expect(entry.key).toMatch(/^[a-z0-9_]{1,40}$/);
    expect(entry.target).toBe("app");
  }
});

it("never shows a caught error's message", async () => {
  vi.mocked(listMailboxes).mockRejectedValue(new Error(SECRET));
  vi.mocked(listGrants).mockRejectedValue(new Error(SECRET));
  for (const key of ["mailboxes", "history_cursor", "mcp_grants"]) {
    expect(await run(key)).toEqual({ status: "fail", detail: "The check could not run." });
  }
});

describe("mailbox connections", () => {
  it("passes when each token refreshes and Gmail answers", async () => {
    mailboxes({ id: "m1" }, { id: "m2" }, { id: "m3", status: "disconnected" });
    expect((await run("mailboxes")).status).toBe("pass");
    expect(forceMailboxRefresh).toHaveBeenCalledTimes(2);
    expect(getProfile).toHaveBeenCalledTimes(2);
  });

  it("warns when none is connected", async () => {
    mailboxes();
    expect((await run("mailboxes")).status).toBe("warn");
  });

  it("fails a paused mailbox without calling Gmail", async () => {
    mailboxes({ id: "m1", status: "paused" });
    expect(await run("mailboxes")).toEqual({ status: "fail", detail: "mailbox m1: paused" });
    expect(forceMailboxRefresh).not.toHaveBeenCalled();
  });

  it.each([
    [new GmailApiError(SECRET, { status: 403 }), "Gmail 403"],
    [new GmailApiError(SECRET, { authError: true }), "needs reconnecting"],
    [new TokenCipherError(SECRET), "token unreadable"],
    [new Error(SECRET), "check failed"],
  ])("reports a failure safely", async (error, text) => {
    vi.mocked(getProfile).mockRejectedValue(error);
    expect(await run("mailboxes")).toEqual({ status: "fail", detail: `mailbox m1: ${text}` });
  });

  it("fails a mailbox that does not answer in time", async () => {
    vi.useFakeTimers();
    vi.mocked(getProfile).mockReturnValue(new Promise(() => {}));
    const result = run("mailboxes");
    await vi.advanceTimersByTimeAsync(9_000);
    expect(await result).toEqual({ status: "fail", detail: "mailbox m1: timed out" });
  });

  it("keeps the detail within 300 characters", async () => {
    mailboxes(...Array.from({ length: 30 }, (_, i) => ({ id: `mailbox-${i}`, status: "paused" })));
    expect((await run("mailboxes")).detail).toHaveLength(300);
  });
});

describe("history cursor", () => {
  it("passes at the poll cap, reading from the stored cursor", async () => {
    vi.mocked(listHistory).mockResolvedValue(page(50));
    expect((await run("history_cursor")).status).toBe("pass");
    expect(listHistory).toHaveBeenCalledWith("a", "100", undefined);
  });

  it("warns above the cap", async () => {
    vi.mocked(listHistory).mockResolvedValue(page(51));
    expect(await run("history_cursor")).toEqual({
      status: "warn",
      detail: "mailbox m1: 51 messages waiting",
    });
  });

  it("stops paging and warns when pages keep coming", async () => {
    vi.mocked(listHistory).mockResolvedValue(page(1, "next"));
    expect((await run("history_cursor")).detail).toBe("mailbox m1: at least 5 messages waiting");
    expect(listHistory).toHaveBeenCalledTimes(5);
  });

  it("fails an expired cursor", async () => {
    vi.mocked(listHistory).mockRejectedValue(new GmailApiError(SECRET, { status: 404 }));
    expect(await run("history_cursor")).toEqual({
      status: "fail",
      detail: "mailbox m1: history cursor expired",
    });
  });

  it("fails a missing cursor", async () => {
    mailboxes({ id: "m1", history_id: null });
    expect((await run("history_cursor")).detail).toBe("mailbox m1: no history cursor");
    expect(listHistory).not.toHaveBeenCalled();
  });
});

describe("protected endpoints", () => {
  it("passes on 401s, sending no credentials and following no redirect", async () => {
    const fetchMock = server();
    expect((await run("endpoint_auth")).status).toBe("pass");
    expect(fetchMock).toHaveBeenCalledTimes(4);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.redirect).toBe("manual");
      expect(init?.headers).toBeUndefined();
    }
  });

  it("fails an endpoint that answers", async () => {
    server((path) => (path === "/api/cron/poll" ? new Response("ran") : undefined));
    expect(await run("endpoint_auth")).toEqual({
      status: "fail",
      detail: "/api/cron/poll returned 200",
    });
  });

  it("fails when unreachable, without the error text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error(SECRET)));
    const result = await run("endpoint_auth");
    expect(result.status).toBe("fail");
    expect(result.detail).toContain("/api/health unreachable");
    expect(result.detail).not.toContain("secret");
  });
});

describe("tracking pixel", () => {
  it("passes on a GIF for a random token", async () => {
    const fetchMock = server();
    expect((await run("tracking_pixel")).status).toBe("pass");
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/api\/t\/o\/[0-9a-f]{48}\.png$/);
  });

  it("fails on anything else", async () => {
    server(() => new Response("<html>"));
    expect((await run("tracking_pixel")).status).toBe("fail");
  });
});

describe("MCP endpoint", () => {
  it("passes when metadata is served and the call is refused", async () => {
    server();
    expect((await run("mcp_endpoint")).status).toBe("pass");
  });

  it("warns when not configured", async () => {
    server(() => Response.json({}, { status: 503 }));
    expect((await run("mcp_endpoint")).status).toBe("warn");
  });

  it("fails when the endpoint answers without a token", async () => {
    server((path) => (path === "/api/mcp" ? Response.json({}) : undefined));
    expect((await run("mcp_endpoint")).detail).toBe("/api/mcp returned 200");
  });

  it("fails metadata that is not JSON", async () => {
    server((path) =>
      path === "/.well-known/oauth-authorization-server" ? new Response("<html>") : undefined,
    );
    expect((await run("mcp_endpoint")).status).toBe("fail");
  });
});

describe("MCP grants", () => {
  it("counts only unrevoked grants past their refresh expiry", async () => {
    vi.mocked(listGrants).mockResolvedValue([
      { provider: "claude", revokedAt: null, refreshExpiresAt: "2026-12-01T00:00:00Z" },
      // An old grant behind a working one is not a problem.
      { provider: "chatgpt", revokedAt: null, refreshExpiresAt: "2026-12-01T00:00:00Z" },
      { provider: "chatgpt", revokedAt: null, refreshExpiresAt: "2027-02-01T00:00:00Z" },
      { revokedAt: "2026-12-02T00:00:00Z", refreshExpiresAt: "2026-12-01T00:00:00Z" },
    ] as never);
    expect(await run("mcp_grants")).toEqual({
      status: "warn",
      detail: "1 expired grant(s) not revoked.",
    });
  });

  it("passes with none expired", async () => {
    expect((await run("mcp_grants")).status).toBe("pass");
  });
});

describe("public pages", () => {
  it("passes when pages answer and the dashboard redirects to login", async () => {
    server();
    expect((await run("public_pages")).status).toBe("pass");
  });

  it("fails a dashboard that renders signed out", async () => {
    server((path) => (path === "/dashboard" ? new Response("ok") : undefined));
    expect((await run("public_pages")).detail).toBe("/dashboard returned 200");
  });

  it("fails a missing favicon", async () => {
    server((path) =>
      path === "/favicon.ico" ? new Response(null, { status: 404 }) : undefined,
    );
    expect((await run("public_pages")).detail).toBe("/favicon.ico returned 404");
  });
});
