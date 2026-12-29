import "server-only";

import { stopIfCancelled } from "@/lib/progress/limit";
import { isDemo } from "@/lib/demo/mode";
import { takeDemoSearch } from "@/lib/demo/search-meter";
import { env } from "@/lib/env";
import { recordUsage } from "@/lib/usage/record";

import { ProviderError, requestJson } from "./http";
import {
  type TavilyResult,
  trimResults,
} from "./tavily-format";

const TAVILY_SEARCH_URL = "https://api.tavily.com/search";
const TAVILY_TIMEOUT_MS = 12_000;
const DEFAULT_MAX_RESULTS = 5;

interface TavilySearchResponse {
  results?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** True when a Tavily key is configured; the Finder bio degrades without one. */
export function isTavilyConfigured(): boolean {
  return env.tavilyApiKey() !== null;
}

function readResult(value: unknown): TavilyResult | null {
  if (!isRecord(value)) return null;
  const title = typeof value.title === "string" ? value.title : "";
  const url = typeof value.url === "string" ? value.url : "";
  const content = typeof value.content === "string" ? value.content : "";
  if (url === "" || content === "") return null;
  const score = typeof value.score === "number" ? value.score : 0;
  return { title, url, content, score };
}

/** Reads a Tavily response into results, dropping malformed entries. */
export function parseTavilyResponse(body: unknown): TavilyResult[] {
  if (!isRecord(body) || !Array.isArray(body.results)) return [];
  return body.results
    .map(readResult)
    .filter((result): result is TavilyResult => result !== null);
}

function tavilyDetail(body: unknown): string | null {
  if (!isRecord(body)) return null;
  const detail = body.detail;
  if (typeof detail === "string") return detail.slice(0, 300);
  if (isRecord(detail) && typeof detail.error === "string") {
    return detail.error.slice(0, 300);
  }
  return null;
}

/**
 * Runs one basic-depth web search. The caller makes exactly one call per user
 * action; this function never retries or loops.
 */
export async function searchTavily(input: {
  query: string;
  maxResults?: number;
  /** Restricts the search to these hosts (Tavily `include_domains`). */
  includeDomains?: readonly string[];
  signal?: AbortSignal;
}): Promise<{ results: TavilyResult[] }> {
  stopIfCancelled();
  const apiKey = env.tavilyApiKey();
  if (apiKey === null) {
    throw new ProviderError("tavily", "auth", "Tavily is not configured");
  }

  const maxResults = Math.min(
    Math.max(input.maxResults ?? DEFAULT_MAX_RESULTS, 1),
    10,
  );

  if (isDemo()) await takeDemoSearch();

  const request = requestJson<TavilySearchResponse>({
    provider: "tavily",
    url: TAVILY_SEARCH_URL,
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}` },
    body: {
      query: input.query,
      search_depth: "basic",
      max_results: maxResults,
      include_answer: false,
      topic: "general",
      ...(input.includeDomains === undefined
        ? {}
        : { include_domains: [...input.includeDomains] }),
    },
    timeoutMs: TAVILY_TIMEOUT_MS,
    signal: input.signal,
    classifyStatus: (status) =>
      status === 429 || status === 432 || status === 433 || status === 434
        ? "rate_limited"
        : null,
    errorDetail: (body) => tavilyDetail(body),
  });

  let parsed: TavilySearchResponse;
  try {
    parsed = await request;
  } catch (error) {
    await recordUsage({
      provider: "tavily",
      outcome: "error",
      credits: 0,
      searchDepth: "basic",
    });
    throw error;
  }

  // Billed whether or not the search found anything.
  await recordUsage({
    provider: "tavily",
    outcome: "ok",
    credits: 1,
    searchDepth: "basic",
  });

  return { results: parseTavilyResponse(parsed) };
}

export { trimResults };
export type { TavilyResult };
