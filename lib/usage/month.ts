/**
 * The bar in the account pop-up (M19): this calendar month's won.dev spend in
 * the app, or this month's searches in the demo. Pure and client-safe.
 *
 * Dates are `YYYY-MM-DD` calendar dates: the Settings timezone in the app, UTC
 * in the demo, whose search limit resets on the UTC month.
 */

/** What the bar fills against. `none`: nothing readable to measure against. */
export type UsageBarSource = "balance" | "budget" | "demo" | "none";

export interface UsageBarData {
  label: string;
  unit: "usd" | "searches";
  used: number;
  limit: number | null;
  /** Used over the limit; 1 or more is full. Null without a limit. */
  share: number | null;
  source: UsageBarSource;
  /** The first day of the next month. */
  resetsOn: string;
}

export const WONDEV_BAR_LABEL = "Won.dev usage";
export const DEMO_BAR_LABEL = "Demo searches";

const SOURCES: readonly UsageBarSource[] = [
  "balance",
  "budget",
  "demo",
  "none",
];

/** The first day of the month after `today`. */
export function nextMonthStart(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  // `month` is 1-based, so as a 0-based index it already names the next one.
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

/** A limit of nothing is full: there is nothing left to spend. */
function shareOf(used: number, limit: number | null): number | null {
  if (limit === null) return null;
  return limit > 0 ? used / limit : 1;
}

/**
 * Fills against the monthly budget. Without one, against what was spent plus
 * what won.dev says is left.
 */
export function buildWondevBar(input: {
  today: string;
  spentUsd: number;
  /** What the key can still spend; null when won.dev could not be read. */
  leftUsd: number | null;
  budgetUsd: number | null;
}): UsageBarData {
  const { spentUsd, leftUsd, budgetUsd } = input;
  const limit =
    budgetUsd ?? (leftUsd !== null ? spentUsd + leftUsd : null);
  return {
    label: WONDEV_BAR_LABEL,
    unit: "usd",
    used: spentUsd,
    limit,
    share: shareOf(spentUsd, limit),
    source:
      budgetUsd !== null ? "budget" : leftUsd !== null ? "balance" : "none",
    resetsOn: nextMonthStart(input.today),
  };
}

export function buildDemoBar(input: {
  today: string;
  used: number;
  cap: number;
}): UsageBarData {
  return {
    label: DEMO_BAR_LABEL,
    unit: "searches",
    used: input.used,
    limit: input.cap,
    share: shareOf(input.used, input.cap),
    source: "demo",
    resetsOn: nextMonthStart(input.today),
  };
}

function isAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Null when the response is not a usage bar. */
export function parseUsageBar(payload: unknown): UsageBarData | null {
  if (typeof payload !== "object" || payload === null) return null;
  const { label, unit, used, limit, share, source, resetsOn } =
    payload as Record<string, unknown>;
  if (
    typeof label !== "string" ||
    (unit !== "usd" && unit !== "searches") ||
    !isAmount(used) ||
    !(limit === null || isAmount(limit)) ||
    !(share === null || isAmount(share)) ||
    !SOURCES.includes(source as UsageBarSource) ||
    typeof resetsOn !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(resetsOn)
  ) {
    return null;
  }
  return {
    label,
    unit,
    used,
    limit,
    share,
    source: source as UsageBarSource,
    resetsOn,
  };
}
