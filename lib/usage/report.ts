/**
 * Builds the Settings > Usage figures from summary rows. Pure and client-safe.
 *
 * Dates are `YYYY-MM-DD` calendar dates in the Settings timezone, matching the
 * bucket starts the summary query returns.
 */

import { zonedParts } from "@/lib/engine/time-window";

import type {
  UsageProvider,
  UsageSummaryRow,
} from "./types";

export const MONTHLY_BUDGET_USD = 49;

/** Retired providers keep their stored rows but stay off the Usage page. */
type ShownProvider = Exclude<UsageProvider, "generect">;

export const PROVIDER_LABELS: Record<ShownProvider, string> = {
  wondev: "won.dev",
  deepseek: "DeepSeek",
  tavily: "Tavily",
  hunter: "Hunter",
  claude_mcp: "Claude (MCP)",
  chatgpt_mcp: "ChatGPT (MCP)",
  chatgpt_plan: "ChatGPT plan",
};

/** Shown only in a month that has rows for them. */
const ONLY_WITH_ROWS: ReadonlySet<ShownProvider> = new Set([
  "hunter",
  "claude_mcp",
  "chatgpt_mcp",
  "chatgpt_plan",
]);

export interface UsageTotals {
  calls: number;
  okCalls: number;
  notFoundCalls: number;
  errorCalls: number;
  inputTokens: number;
  outputTokens: number;
  credits: number;
  basicSearches: number;
  advancedSearches: number;
  costUsd: number;
}

export interface ProviderUsage extends UsageTotals {
  provider: ShownProvider;
  label: string;
}

export interface UsageReport {
  monthLabel: string;
  totalUsd: number;
  /** What the total is measured against. */
  budgetUsd: number;
  /** Held by requests not yet settled; only the demo has any. */
  pendingUsd?: number;
  /** Total over the budget; above 1 means over budget. */
  budgetShare: number;
  providers: ProviderUsage[];
  hasUsage: boolean;
}

/** The calendar date of `now` in `timezone`. */
export function localDate(now: Date, timezone: string): string {
  const { year, month, day } = zonedParts(now, timezone);
  return isoDate(new Date(Date.UTC(year, month - 1, day)));
}

// Calendar arithmetic runs on UTC midnights, so daylight saving cannot shift it.
function parseDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function monthStart(today: string): string {
  return `${today.slice(0, 7)}-01`;
}

const LONG_MONTH_LABEL = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

// Costs are summed as whole hundred-millionths of a dollar so that the provider
// and total sums agree exactly.
const COST_SCALE = 1e8;

function costUnits(row: UsageSummaryRow): number {
  return Math.round(row.costUsd * COST_SCALE);
}

function sumRows(rows: UsageSummaryRow[]): UsageTotals {
  const totals: UsageTotals = {
    calls: 0,
    okCalls: 0,
    notFoundCalls: 0,
    errorCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    credits: 0,
    basicSearches: 0,
    advancedSearches: 0,
    costUsd: 0,
  };
  let units = 0;
  for (const row of rows) {
    totals.calls += row.calls;
    totals.okCalls += row.okCalls;
    totals.notFoundCalls += row.notFoundCalls;
    totals.errorCalls += row.errorCalls;
    totals.inputTokens += row.inputTokens;
    totals.outputTokens += row.outputTokens;
    totals.credits += row.credits;
    totals.basicSearches += row.basicSearches;
    totals.advancedSearches += row.advancedSearches;
    units += costUnits(row);
  }
  totals.costUsd = units / COST_SCALE;
  return totals;
}

export function buildUsageReport(input: {
  today: string;
  /** Month-bucket rows from the start of the current month. */
  monthRows: UsageSummaryRow[];
}): UsageReport {
  const { today } = input;
  const currentMonth = monthStart(today);
  const monthRows = input.monthRows.filter(
    (row) => row.bucket === currentMonth && row.provider !== "generect",
  );
  const total = sumRows(monthRows);

  const providers = (Object.keys(PROVIDER_LABELS) as ShownProvider[])
    .filter(
      (provider) =>
        !ONLY_WITH_ROWS.has(provider) ||
        monthRows.some((row) => row.provider === provider),
    )
    .map((provider) => ({
      provider,
      label: PROVIDER_LABELS[provider],
      ...sumRows(monthRows.filter((row) => row.provider === provider)),
    }));

  return {
    monthLabel: LONG_MONTH_LABEL.format(parseDate(currentMonth)),
    totalUsd: total.costUsd,
    budgetUsd: MONTHLY_BUDGET_USD,
    budgetShare: total.costUsd / MONTHLY_BUDGET_USD,
    providers,
    hasUsage: total.calls > 0,
  };
}

const CENTS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const SUB_CENT = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 4,
});

/** Keeps a fraction of a cent visible instead of rounding it to $0.00. */
export function formatUsd(value: number): string {
  if (value > 0 && value < 0.0001) return "<$0.0001";
  if (value > 0 && value < 0.01) return SUB_CENT.format(value);
  return CENTS.format(value);
}

export function formatShare(share: number): string {
  if (share > 0 && share < 0.01) return "<1%";
  // Just over budget must not read as exactly 100%.
  if (share > 1) return `${Math.ceil(share * 100)}%`;
  return `${Math.floor(share * 100)}%`;
}

export function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}
