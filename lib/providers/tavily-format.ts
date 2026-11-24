/** Pure shaping helpers for Tavily search results. Client-safe. */

export interface TavilyResult {
  title: string;
  url: string;
  content: string;
  score: number;
}

export interface TrimOptions {
  limit?: number;
  maxCharsPerResult?: number;
  maxTotalChars?: number;
}

const DEFAULT_LIMIT = 5;
const DEFAULT_CHARS_PER_RESULT = 1_200;
const DEFAULT_TOTAL_CHARS = 6_000;

function trimText(value: string, max: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Keeps the top results and caps their text so prompts stay small and cheap.
 * The total cap stops adding results once the budget is spent.
 */
export function trimResults(
  results: readonly TavilyResult[],
  options: TrimOptions = {},
): TavilyResult[] {
  const limit = options.limit ?? DEFAULT_LIMIT;
  const perResult = options.maxCharsPerResult ?? DEFAULT_CHARS_PER_RESULT;
  const total = options.maxTotalChars ?? DEFAULT_TOTAL_CHARS;

  const trimmed: TavilyResult[] = [];
  let used = 0;

  for (const result of results.slice(0, limit)) {
    if (used >= total) break;
    const content = trimText(result.content, Math.min(perResult, total - used));
    if (content === "") continue;
    trimmed.push({
      title: trimText(result.title, 200),
      url: result.url,
      content,
      score: result.score,
    });
    used += content.length;
  }

  return trimmed;
}

/** Formats results for a model prompt, numbered with their URLs. */
export function formatResultsForPrompt(
  results: readonly TavilyResult[],
): string {
  return results
    .map(
      (result, index) =>
        `[${index + 1}] ${result.title}\nURL: ${result.url}\n${result.content}`,
    )
    .join("\n\n");
}

/** Turns results into a text corpus for grounding checks. */
export function resultsCorpus(results: readonly TavilyResult[]): string {
  return results
    .map((result) => `${result.title}\n${result.url}\n${result.content}`)
    .join("\n");
}

/** The result URLs a generated bio is grounded in. */
export function sourcesFromResults(
  results: readonly TavilyResult[],
): string[] {
  return results.map((result) => result.url);
}
