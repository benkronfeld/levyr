import { describe, expect, it } from "vitest";

import {
  formatResultsForPrompt,
  resultsCorpus,
  sourcesFromResults,
  trimResults,
  type TavilyResult,
} from "./tavily-format";

function result(
  url: string,
  content = "Some useful content about the person.",
  title = "Title",
): TavilyResult {
  return { title, url, content, score: 0.9 };
}

describe("trimResults", () => {
  it("keeps the top five results and caps each snippet", () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      result(`https://example.com/${index}`, "x".repeat(2_000)),
    );

    const trimmed = trimResults(many, { maxCharsPerResult: 100 });

    expect(trimmed).toHaveLength(5);
    expect(trimmed[0].content.length).toBeLessThanOrEqual(100);
  });

  it("stops adding results once the total budget is spent", () => {
    const results = [
      result("https://example.com/1", "x".repeat(400)),
      result("https://example.com/2", "y".repeat(400)),
    ];

    const trimmed = trimResults(results, {
      maxCharsPerResult: 400,
      maxTotalChars: 400,
    });

    expect(trimmed).toHaveLength(1);
  });

  it("drops empty snippets", () => {
    expect(trimResults([result("https://example.com", "   ")])).toEqual([]);
  });
});

describe("formatResultsForPrompt", () => {
  it("numbers results and includes their URLs", () => {
    const text = formatResultsForPrompt([
      result("https://example.com/a", "First body", "First"),
      result("https://example.com/b", "Second body", "Second"),
    ]);

    expect(text).toContain("[1] First\nURL: https://example.com/a\nFirst body");
    expect(text).toContain("[2] Second\nURL: https://example.com/b");
  });
});

describe("sourcesFromResults / resultsCorpus", () => {
  it("exposes the URLs and a searchable corpus", () => {
    const results = [result("https://example.com/a", "Jane Doe works at Acme")];

    expect(sourcesFromResults(results)).toEqual(["https://example.com/a"]);
    expect(resultsCorpus(results)).toContain("Jane Doe works at Acme");
  });
});
