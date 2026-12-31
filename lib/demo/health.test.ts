import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/demo/health/route";

import { FORBIDDEN_DEMO_ENV } from "./mode";

vi.mock("server-only", () => ({}));

/** Answers the store's one read with `rows`. */
function serveStore(rows: unknown, status = 200) {
  const mock = vi.fn(async (input: unknown, init?: RequestInit) => {
    expect(String(input)).toContain("/rest/v1/invites");
    expect(init?.method ?? "GET").toBe("GET");
    return Response.json(rows, { status });
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

async function read() {
  const response = await GET();
  expect(response.headers.get("cache-control")).toBe("no-store");
  return (await response.json()) as Record<string, unknown>;
}

describe("GET /api/demo/health", () => {
  beforeEach(() => {
    for (const name of FORBIDDEN_DEMO_ENV) vi.stubEnv(name, "");
    vi.stubEnv("DEMO_MODE", "1");
    vi.stubEnv("DEMO_SUPABASE_URL", "https://store.example.com");
    vi.stubEnv("DEMO_SUPABASE_SERVICE_ROLE_KEY", "store-key");
    vi.stubEnv("DEMO_GLOBAL_CAP_USD", "20");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("is absent outside the demo", async () => {
    vi.stubEnv("DEMO_MODE", "");
    expect((await GET()).status).toBe(404);
  });

  it("answers booleans only", async () => {
    serveStore([{ spent_usd: "1.5" }, { spent_usd: 2 }]);
    expect(await read()).toEqual({
      demoMode: true,
      noGmailKey: true,
      noProductionEnv: true,
      fixtures: true,
      store: true,
      spendBelowCap: true,
    });
  });

  it("flags a Gmail key without naming or echoing it", async () => {
    serveStore([]);
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "very-secret");
    const body = await read();
    expect(body).toMatchObject({ noGmailKey: false, noProductionEnv: false });
    expect(JSON.stringify(body)).not.toMatch(/very-secret|GOOGLE/);
  });

  it("flags spend at the cap", async () => {
    serveStore([{ spent_usd: 12 }, { spent_usd: 8 }]);
    expect(await read()).toMatchObject({ store: true, spendBelowCap: false });
  });

  it("sums past one page", async () => {
    const full = Array.from({ length: 1000 }, () => ({ spent_usd: 0.015 }));
    const mock = serveStore(full);
    mock.mockImplementationOnce(async () => Response.json(full));
    mock.mockImplementationOnce(async () =>
      Response.json([{ spent_usd: 6 }]),
    );
    expect(await read()).toMatchObject({ store: true, spendBelowCap: false });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("reports an unreadable store", async () => {
    serveStore({ message: "nope" }, 400);
    expect(await read()).toMatchObject({ store: false, spendBelowCap: false });
  });

  it("reports a store that is not configured", async () => {
    vi.stubEnv("DEMO_SUPABASE_URL", "");
    expect(await read()).toMatchObject({ store: false, spendBelowCap: false });
  });

  it("uses the local store in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEMO_SUPABASE_URL", "");
    vi.stubEnv("DEMO_SUPABASE_SERVICE_ROLE_KEY", "");
    expect(await read()).toMatchObject({ store: true, spendBelowCap: true });
  });
});
