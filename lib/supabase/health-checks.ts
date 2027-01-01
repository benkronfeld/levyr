import "server-only";

import { TWO_DAY_RETENTION_DAYS } from "@/lib/health/thresholds";
import type {
  CheckStatus,
  CheckTarget,
  RunTrigger,
} from "@/lib/health/two-day/types";
import { supabaseAdmin } from "@/lib/supabase/admin";

const TABLE = "health_check_results";
/** Far more than one run has checks. */
const RUN_ROW_LIMIT = 200;

export interface StoredCheck {
  target: CheckTarget;
  key: string;
  status: CheckStatus;
  detail: string;
}

export interface StoredRun {
  checkedAt: string;
  results: StoredCheck[];
}

interface Row {
  run_id: string;
  target: CheckTarget;
  check_key: string;
  status: CheckStatus;
  detail: string | null;
  checked_at: string;
}

/** One statement, so a run is either complete or absent. */
export async function insertHealthRun(
  runId: string,
  trigger: RunTrigger,
  results: readonly StoredCheck[],
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from(TABLE)
    .insert(
      results.map((result) => ({
        run_id: runId,
        trigger,
        target: result.target,
        check_key: result.key,
        status: result.status,
        detail: result.detail,
      })),
    );
  if (error) throw new Error(`insertHealthRun failed: ${error.message}`);
}

/** The newest run of either trigger; null before the first. */
export async function getLatestHealthRun(): Promise<StoredRun | null> {
  const { data, error } = await supabaseAdmin()
    .from(TABLE)
    .select("run_id, target, check_key, status, detail, checked_at")
    .order("checked_at", { ascending: false })
    .limit(RUN_ROW_LIMIT);
  if (error) throw new Error(`getLatestHealthRun failed: ${error.message}`);
  const rows = (data ?? []) as Row[];
  if (rows.length === 0) return null;
  const [newest] = rows;
  return {
    checkedAt: newest.checked_at,
    results: rows
      .filter((row) => row.run_id === newest.run_id)
      .map((row) => ({
        target: row.target,
        key: row.check_key,
        status: row.status,
        detail: row.detail ?? "",
      })),
  };
}

/** When a run last completed: of either trigger, or of the one given. */
export async function getLastRunAt(
  trigger?: RunTrigger,
): Promise<string | null> {
  let query = supabaseAdmin().from(TABLE).select("checked_at");
  if (trigger !== undefined) query = query.eq("trigger", trigger);
  const { data, error } = await query
    .order("checked_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`getLastRunAt failed: ${error.message}`);
  return (data as { checked_at: string } | null)?.checked_at ?? null;
}

export async function purgeOldHealthResults(now = new Date()): Promise<void> {
  const before = new Date(
    now.getTime() - TWO_DAY_RETENTION_DAYS * 86_400_000,
  );
  const { error } = await supabaseAdmin()
    .from(TABLE)
    .delete()
    .lt("checked_at", before.toISOString());
  if (error) throw new Error(`purgeOldHealthResults failed: ${error.message}`);
}
