/** What one visitor's requests have cost against their credit. Client-safe. */

import {
  PROVIDER_LABELS,
  type UsageReport,
} from "@/lib/usage/report";

/** The demo's stored counters for one provider. */
export interface DemoProviderSpend {
  provider: "deepseek" | "tavily" | "wondev";
  calls: number;
  ok_calls: number;
  input_tokens: number;
  output_tokens: number;
  credits: number;
  basic_searches: number;
  cost_usd: number;
}

export interface DemoCredit {
  limit_usd: number;
  spent_usd: number;
  remaining_usd: number;
  providers: DemoProviderSpend[];
}

const PROVIDERS = ["deepseek", "tavily", "wondev"] as const;

/** The visitor's real usage in the app's report shape, zero until they spend. */
export function demoUsageReport(credit: DemoCredit): UsageReport {
  const providers = PROVIDERS.map((provider) => {
    const row = credit.providers.find((item) => item.provider === provider);
    return {
      provider,
      label: PROVIDER_LABELS[provider],
      calls: row?.calls ?? 0,
      okCalls: row?.ok_calls ?? 0,
      notFoundCalls: 0,
      errorCalls: 0,
      inputTokens: row?.input_tokens ?? 0,
      outputTokens: row?.output_tokens ?? 0,
      credits: row?.credits ?? 0,
      basicSearches: row?.basic_searches ?? 0,
      advancedSearches: 0,
      costUsd: row?.cost_usd ?? 0,
    };
  });
  // Credit held by a request still running, or one that never finished.
  const held =
    credit.spent_usd - providers.reduce((sum, row) => sum + row.costUsd, 0);

  return {
    monthLabel: "Your demo credit",
    totalUsd: credit.spent_usd,
    budgetUsd: credit.limit_usd,
    budgetShare: credit.limit_usd > 0 ? credit.spent_usd / credit.limit_usd : 1,
    pendingUsd: held > 1e-6 ? held : 0,
    providers,
    hasUsage: true,
  };
}

function isRow(value: unknown): value is DemoProviderSpend {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    PROVIDERS.includes(row.provider as (typeof PROVIDERS)[number]) &&
    [
      row.calls,
      row.ok_calls,
      row.input_tokens,
      row.output_tokens,
      row.credits,
      row.basic_searches,
      row.cost_usd,
    ].every((count) => typeof count === "number")
  );
}

/** Null when the response is not a credit balance. */
export function parseDemoCredit(payload: unknown): DemoCredit | null {
  if (typeof payload !== "object" || payload === null) return null;
  const { limit_usd, spent_usd, remaining_usd, providers } =
    payload as Partial<DemoCredit>;
  return typeof limit_usd === "number" &&
    typeof spent_usd === "number" &&
    typeof remaining_usd === "number" &&
    Array.isArray(providers) &&
    providers.every(isRow)
    ? { limit_usd, spent_usd, remaining_usd, providers }
    : null;
}
