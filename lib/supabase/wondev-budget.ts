import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";

/*
 * The won.dev monthly budget (M19). Read apart from `getSettings()`, which the
 * sending engine uses: before the column's migration is applied, only the usage
 * bar and its form are affected.
 */

/** Null when no budget is set, or when it cannot be read. */
export async function getWondevBudget(): Promise<number | null> {
  const { data, error } = await supabaseAdmin()
    .from("settings")
    .select("wondev_monthly_budget_usd")
    .eq("id", 1)
    .maybeSingle();

  if (error) return null;
  const value = (data as { wondev_monthly_budget_usd?: unknown } | null)
    ?.wondev_monthly_budget_usd;
  // PostgREST may send numerics as strings.
  const budget = Number(value ?? 0);
  return Number.isFinite(budget) && budget > 0 ? budget : null;
}

/** Null clears the budget. */
export async function setWondevBudget(value: number | null): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("settings")
    .update({ wondev_monthly_budget_usd: value })
    .eq("id", 1);

  if (error) throw new Error(`setWondevBudget failed: ${error.message}`);
}
