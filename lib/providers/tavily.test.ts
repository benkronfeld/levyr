import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/usage/record", () => ({ recordUsage: vi.fn() }));

import { recordUsage } from "@/lib/usage/record";

import { parseTavilyResponse, searchTavily } from "./tavily";

describe("parseTavilyResponse", () => {
  it("reads well-formed results", () => {
    const results = parseTavilyResponse({
      results: [
        {
          title: "Jane Doe - Acme",
          url: "https://example.com/jane",
          content: "Jane Doe is a designer at Acme.",
          score: 0.8,
        },
      ],
    });

    expect(results).toEqual([
      {
        title: "Jane Doe - Acme",
        url: "https://example.com/jane",
        content: "Jane Doe is a designer at Acme.",
        score: 0.8,
      },
    ]);
  });

  it("drops malformed entries and missing URL/content", () => {
    const results = parseTavilyResponse({
      results: [
        { url: "https://example.com/ok", content: "body" },
        { url: "", content: "body" },
        { url: "https://example.com/no-content", content: "" },
        "nope",
      ],
    });

    expect(results).toHaveLength(1);
    expect(results[0].url).toBe("https://example.com/ok");
  });

  it("returns an empty list for a missing results array", () => {
    expect(parseTavilyResponse({})).toEqual([]);
    expect(parseTavilyResponse(null)).toEqual([]);
  });
});

describe("usage recording", () => {
  const QUERY = '"Jane Doe" acme.com';
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("TAVILY_API_KEY", "test-key");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    vi.mocked(recordUsage).mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("bills one basic credit, even with no results, and keeps no text", async () => {
    fetchMock.mockResolvedValue(Response.json({ results: [] }));

    await searchTavily({ query: QUERY });

    expect(vi.mocked(recordUsage).mock.calls).toEqual([
      [{ provider: "tavily", outcome: "ok", credits: 1, searchDepth: "basic" }],
    ]);
  });

  it("records a failed search with no credit", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 432 }));

    await expect(searchTavily({ query: QUERY })).rejects.toMatchObject({
      kind: "rate_limited",
    });

    expect(vi.mocked(recordUsage).mock.calls).toEqual([
      [
        {
          provider: "tavily",
          outcome: "error",
          credits: 0,
          searchDepth: "basic",
        },
      ],
    ]);
  });

  it("records nothing when not configured", async () => {
    vi.stubEnv("TAVILY_API_KEY", "");
    // lib/env caches a key once read, so load a fresh copy.
    vi.resetModules();
    const fresh = await import("./tavily");

    await expect(fresh.searchTavily({ query: QUERY })).rejects.toThrow();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(recordUsage).not.toHaveBeenCalled();
  });
});
