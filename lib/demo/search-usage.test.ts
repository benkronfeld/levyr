import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { from, eq, maybeSingle, rpc } = vi.hoisted(() => ({
  from: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/demo/mode", () => ({ isDemo: () => true }));
vi.mock("@/lib/demo/visitor", () => ({ visitorHash: () => "hash" }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from, rpc }),
}));

import { readSearchesUsed } from "./budget";
import { visitorSearchCap, visitorSearchMeter } from "./find-service";
import { localSearchesUsed, localTakeSearch } from "./local-store";
import { GET } from "@/app/api/demo/credit/route";

const query = { select: () => query, eq, maybeSingle };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T23:30:00Z"));
  vi.stubEnv("DEMO_SUPABASE_URL", "https://demo.example.com");
  vi.stubEnv("DEMO_SUPABASE_SERVICE_ROLE_KEY", "key");
  eq.mockReset().mockReturnValue(query);
  maybeSingle.mockReset().mockResolvedValue({ data: null, error: null });
  rpc.mockReset();
  from.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("demo searches used", () => {
  it("reads the current UTC month, 0 without a row", async () => {
    from.mockReturnValue(query);
    await expect(readSearchesUsed("visitor")).resolves.toBe(0);
    expect(from).toHaveBeenCalledWith("search_usage");
    expect(eq).toHaveBeenCalledWith("invite_id", "visitor");
    expect(eq).toHaveBeenCalledWith("month", "2026-12-01");

    maybeSingle.mockResolvedValue({ data: { used: 12 }, error: null });
    await expect(readSearchesUsed("visitor")).resolves.toBe(12);
  });

  it("counts in the local store too", () => {
    expect(localSearchesUsed("local")).toBe(0);
    localTakeSearch("local", 5);
    expect(localSearchesUsed("local")).toBe(1);
  });

  it("uses one visitor cap for the meter and the bar", async () => {
    vi.stubEnv("DEMO_TAVILY_VISITOR_CREDITS", "40");
    rpc.mockResolvedValue({ data: "ok", error: null });
    await visitorSearchMeter("visitor").take();
    expect(visitorSearchCap()).toBe(40);
    expect(rpc).toHaveBeenCalledWith(
      "demo_take_search",
      expect.objectContaining({ p_visitor_cap: 40 }),
    );
  });
});

describe("GET /api/demo/credit", () => {
  const credit = { limit_usd: 1, spent_usd: 0.25, remaining_usd: 0.75 };

  function store(searches: { data: unknown; error: unknown }) {
    maybeSingle.mockResolvedValue(searches);
    rpc.mockResolvedValue({ data: credit, error: null });
    from.mockImplementation((table: string) => {
      if (table === "search_usage") return query;
      if (table === "provider_usage") {
        return { select: () => ({ eq: async () => ({ data: [] }) }) };
      }
      return {
        upsert: async () => ({}),
        select: () => ({
          eq: () => ({ single: async () => ({ data: { id: "visitor" } }) }),
        }),
      };
    });
  }

  const get = () => GET(new Request("http://localhost/api/demo/credit"));

  it("adds the search bar", async () => {
    store({ data: { used: 30 }, error: null });
    await expect((await get()).json()).resolves.toMatchObject({
      ...credit,
      searches: {
        unit: "searches",
        source: "demo",
        used: 30,
        limit: 150,
        share: 0.2,
        resetsOn: "2027-01-01",
      },
    });
  });

  it("keeps the credit figures when the search read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    store({ data: null, error: { message: "down" } });
    const response = await get();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ...credit,
      searches: null,
    });
  });
});
