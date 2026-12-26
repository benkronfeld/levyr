/** Sample provider figures and the visitor's chat credit. Client-safe. */

import { buildUsageReport, localDate, monthStart } from "@/lib/usage/report";
import type { UsageSummaryRow } from "@/lib/usage/types";

export interface DemoCredit {
  limit_usd: number;
  spent_usd: number;
  remaining_usd: number;
}

/** Fixed figures, dated in the current month. None of them are real calls. */
export function demoUsageReport(now: Date, timezone: string) {
  const today = localDate(now, timezone);
  const row: UsageSummaryRow = {
    bucket: monthStart(today),
    provider: "deepseek",
    feature: "chatbox",
    calls: 0,
    okCalls: 0,
    notFoundCalls: 0,
    errorCalls: 0,
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    credits: 0,
    basicSearches: 0,
    advancedSearches: 0,
    costUsd: 0,
  };

  return buildUsageReport({
    today,
    monthRows: [
      {
        ...row,
        calls: 214,
        okCalls: 214,
        inputTokens: 1_860_000,
        outputTokens: 142_000,
        costUsd: 0.37,
      },
      // Inside Tavily's free monthly credits, so it costs nothing.
      {
        ...row,
        provider: "tavily",
        feature: "add_lead",
        calls: 168,
        okCalls: 168,
        credits: 226,
        basicSearches: 110,
        advancedSearches: 58,
      },
      {
        ...row,
        provider: "generect",
        feature: "add_lead",
        calls: 57,
        okCalls: 42,
        notFoundCalls: 15,
        costUsd: 0.84,
      },
    ],
  });
}

/** Null when the response is not a credit balance. */
export function parseDemoCredit(payload: unknown): DemoCredit | null {
  if (typeof payload !== "object" || payload === null) return null;
  const { limit_usd, spent_usd, remaining_usd } =
    payload as Partial<DemoCredit>;
  return typeof limit_usd === "number" &&
    typeof spent_usd === "number" &&
    typeof remaining_usd === "number"
    ? { limit_usd, spent_usd, remaining_usd }
    : null;
}
