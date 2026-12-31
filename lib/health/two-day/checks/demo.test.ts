import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CheckContext } from "../types";
import { demoChecks } from "./demo";

vi.mock("server-only", () => ({}));

const context: CheckContext = {
  now: new Date("2026-12-30T12:00:00Z"),
  appOrigin: "https://app.example.com",
  demoOrigin: "https://demo.example.com",
  lastRunAt: null,
};

const healthy = {
  demoMode: true,
  noGmailKey: true,
  noProductionEnv: true,
  fixtures: true,
  store: true,
  spendBelowCap: true,
};

type Route = (url: URL, init: RequestInit) => Response | undefined;

const refusal = () =>
  Response.json({ error: "demo_unavailable" }, { status: 403 });

/** A healthy demo, with `override` answering first. */
function serve(override: Route = () => undefined) {
  const mock = vi.fn(async (input: string, init: RequestInit) => {
    const url = new URL(input);
    const custom = override(url, init);
    if (custom) return custom;
    if (url.pathname === "/dashboard") {
      return new Response("<html></html>", {
        headers: { "x-robots-tag": "noindex, nofollow" },
      });
    }
    if (url.pathname === "/api/demo/health") return Response.json(healthy);
    if (url.pathname === "/api/demo/chat") {
      return Response.json({ error: "invalid_request" }, { status: 400 });
    }
    return refusal();
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

const serveHealth = (changes: Partial<typeof healthy>) =>
  serve((url) =>
    url.pathname === "/api/demo/health"
      ? Response.json({ ...healthy, ...changes })
      : undefined,
  );

function run(key: string) {
  const check = demoChecks.find((item) => item.key === key);
  if (!check) throw new Error(`no check ${key}`);
  return check.run(context);
}

describe("demo checks", () => {
  beforeEach(() => {
    serve();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("have unique, valid keys and target the demo", () => {
    const keys = demoChecks.map((check) => check.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const check of demoChecks) {
      expect(check.key).toMatch(/^[a-z0-9_]{1,40}$/);
      expect(check.target).toBe("demo");
    }
  });

  it.each(demoChecks.map((check) => check.key))(
    "%s passes on a healthy demo",
    async (key) => {
      await expect(run(key)).resolves.toMatchObject({ status: "pass" });
    },
  );

  it.each(demoChecks.map((check) => check.key))(
    "%s fails, without throwing, when the demo is down",
    async (key) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockRejectedValue(new Error("ECONNREFUSED secret-host")),
      );
      await expect(run(key)).resolves.toEqual({
        status: "fail",
        detail: "The demo did not answer.",
      });
    },
  );

  it("demo_reachable fails on a bad status", async () => {
    serve(() => new Response(null, { status: 500 }));
    await expect(run("demo_reachable")).resolves.toMatchObject({
      status: "fail",
    });
  });

  it("demo_noindex accepts a meta tag and fails with neither", async () => {
    serve(
      () =>
        new Response('<meta name="robots" content="noindex, nofollow"/>'),
    );
    await expect(run("demo_noindex")).resolves.toMatchObject({
      status: "pass",
    });
    serve(() => new Response("<html>noindex</html>"));
    await expect(run("demo_noindex")).resolves.toMatchObject({
      status: "fail",
    });
  });

  it("demo_fixtures fails when they do not load", async () => {
    serveHealth({ fixtures: false });
    await expect(run("demo_fixtures")).resolves.toMatchObject({
      status: "fail",
    });
  });

  it("demo_chat sends an empty body and fails on another answer", async () => {
    const mock = serve();
    await run("demo_chat");
    expect(mock.mock.calls[0][1]).toMatchObject({ method: "POST", body: "{}" });
    serve(() => Response.json({ error: "demo_unavailable" }, { status: 503 }));
    await expect(run("demo_chat")).resolves.toMatchObject({ status: "fail" });
  });

  it.each(["demoMode", "noGmailKey", "noProductionEnv"] as const)(
    "demo_isolation fails when %s is false",
    async (field) => {
      serveHealth({ [field]: false });
      await expect(run("demo_isolation")).resolves.toMatchObject({
        status: "fail",
      });
    },
  );

  it("demo_refused_routes names a route that got through", async () => {
    serve((url) =>
      url.pathname === "/api/cron/tick"
        ? Response.json({ error: "unauthorized" }, { status: 401 })
        : undefined,
    );
    await expect(run("demo_refused_routes")).resolves.toEqual({
      status: "fail",
      detail: "Not refused by the demo: cron tick (HTTP 401).",
    });
  });

  it("demo_refused_routes keeps its detail short", async () => {
    serve(() => new Response(null, { status: 200 }));
    const { detail } = await run("demo_refused_routes");
    expect(detail.length).toBeLessThanOrEqual(300);
  });

  it("demo_store and demo_spend fail when the store is down", async () => {
    serveHealth({ store: false, spendBelowCap: false });
    await expect(run("demo_store")).resolves.toMatchObject({ status: "fail" });
    await expect(run("demo_spend")).resolves.toEqual({
      status: "fail",
      detail: "Demo spend could not be read.",
    });
  });

  it("demo_spend fails at the cap", async () => {
    serveHealth({ spendBelowCap: false });
    await expect(run("demo_spend")).resolves.toMatchObject({ status: "fail" });
  });

  it("reports a health route that is missing or malformed", async () => {
    serve(() => refusal());
    await expect(run("demo_store")).resolves.toMatchObject({
      status: "fail",
      detail: "The demo health route answered HTTP 403.",
    });
    serve(() => Response.json({ demoMode: true }));
    await expect(run("demo_store")).resolves.toMatchObject({ status: "fail" });
  });
});
