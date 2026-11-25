import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parseTavilyResponse } from "./tavily";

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
