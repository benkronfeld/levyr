import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as callback } from "@/app/api/mailboxes/callback/route";
import { GET as check } from "@/app/api/spike/check/route";
import { POST as send } from "@/app/api/spike/send/route";
import { POST as tokenStatus } from "@/app/api/spike/token-status/route";
import { POST as unlock } from "@/app/api/spike/unlock/route";
import { getOwner } from "@/lib/auth/current-user";
import { exchangeCode } from "@/lib/gmail/oauth";
import { isSpikeUnlocked } from "@/lib/spike/guard";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "s" }) }),
}));
vi.mock("@/lib/auth/current-user", () => ({ getOwner: vi.fn() }));
vi.mock("@/lib/gmail/oauth", () => ({
  exchangeCode: vi.fn(),
  GMAIL_SCOPES: [],
}));
vi.mock("@/lib/spike/guard", () => ({
  isSpikeUnlocked: vi.fn(),
  lockedResponse: vi.fn(),
}));

const URL_BASE = "https://app.example/api";
const post = (path: string) =>
  new Request(`${URL_BASE}${path}`, { method: "POST", body: "{}" });

beforeEach(() => {
  vi.mocked(getOwner).mockResolvedValue(null);
});

describe("routes without an owner session", () => {
  it("does not connect a mailbox from the OAuth callback", async () => {
    const response = await callback(
      new Request(`${URL_BASE}/mailboxes/callback?code=c&state=s`),
    );
    expect(response.headers.get("location")).toBe(
      "https://app.example/settings?error=state_mismatch",
    );
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  it.each([
    ["check", () => check(new Request(`${URL_BASE}/spike/check`))],
    ["send", () => send(post("/spike/send"))],
    ["token-status", () => tokenStatus(post("/spike/token-status"))],
    ["unlock", () => unlock(post("/spike/unlock"))],
  ])("refuses spike %s", async (_name, call) => {
    const response = await call();
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(isSpikeUnlocked).not.toHaveBeenCalled();
  });
});
