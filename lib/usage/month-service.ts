import "server-only";

import {
  getWondevLeftUsd,
  getWondevSpentUsd,
} from "@/lib/finder/wondev-account";
import { getUsageSummary } from "@/lib/supabase/api-usage";
import { getSettings } from "@/lib/supabase/settings";
import { getWondevBudget } from "@/lib/supabase/wondev-budget";
import { buildWondevBar, type UsageBarData } from "@/lib/usage/month";
import { localDate, monthStart } from "@/lib/usage/report";

// Summed as whole hundred-millionths of a dollar, as report.ts does.
const COST_SCALE = 1e8;

/** The app's own log of this month's won.dev spend, in USD. */
async function loggedSpend(today: string, timezone: string): Promise<number> {
  const month = monthStart(today);
  const rows = await getUsageSummary({
    bucket: "month",
    from: month,
    timezone,
  });
  const units = rows
    .filter((row) => row.provider === "wondev" && row.bucket === month)
    .reduce((sum, row) => sum + Math.round(row.costUsd * COST_SCALE), 0);
  return units / COST_SCALE;
}

/**
 * This month's won.dev spend, as won.dev counts it. It only counts back in
 * 24-hour periods, so the start of a month can include part of the last day of
 * the one before. The app's log stands in when won.dev cannot be read.
 */
async function monthSpend(): Promise<{ today: string; spentUsd: number }> {
  const { timezone } = await getSettings();
  const today = localDate(new Date(), timezone);
  const spentUsd =
    (await getWondevSpentUsd(Number(today.slice(8, 10)))) ??
    (await loggedSpend(today, timezone));
  return { today, spentUsd };
}

export async function getMonthUsageBar(): Promise<UsageBarData> {
  const [{ today, spentUsd }, budgetUsd] = await Promise.all([
    monthSpend(),
    getWondevBudget(),
  ]);
  // won.dev is only asked when there is no budget to measure against.
  const leftUsd = budgetUsd === null ? await getWondevLeftUsd() : null;
  return buildWondevBar({ today, spentUsd, leftUsd, budgetUsd });
}
