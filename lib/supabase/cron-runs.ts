import "server-only";

import { RUN_RETENTION_DAYS } from "@/lib/health/thresholds";
import type { CronRun, JobName } from "@/lib/health/types";
import { supabaseAdmin } from "@/lib/supabase/admin";

interface Row {
  id: string;
  job: JobName;
  started_at: string;
  finished_at: string | null;
  outcome: CronRun["outcome"];
  counters: Record<string, number> | null;
  error_code: string | null;
}

const toRun = (row: Row): CronRun => ({
  id: row.id,
  job: row.job,
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  outcome: row.outcome,
  counters: row.counters ?? {},
  errorCode: row.error_code,
});

export async function insertCronRun(job: JobName): Promise<string> {
  const { data, error } = await supabaseAdmin()
    .from("cron_runs")
    .insert({ job })
    .select("id")
    .single();
  if (error) throw new Error(`insertCronRun failed: ${error.message}`);
  return (data as { id: string }).id;
}

export async function finishCronRun(
  id: string,
  result: {
    outcome: "ok" | "error";
    counters: Record<string, number>;
    errorCode: string | null;
  },
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("cron_runs")
    .update({
      finished_at: new Date().toISOString(),
      outcome: result.outcome,
      counters: result.counters,
      error_code: result.errorCode,
    })
    .eq("id", id);
  if (error) throw new Error(`finishCronRun failed: ${error.message}`);
}

/** The newest run of a job with this outcome. */
export async function getLatestRun(
  job: JobName,
  outcome: "ok" | "error",
): Promise<CronRun | null> {
  const { data, error } = await supabaseAdmin()
    .from("cron_runs")
    .select("*")
    .eq("job", job)
    .eq("outcome", outcome)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`getLatestRun failed: ${error.message}`);
  return data === null ? null : toRun(data as Row);
}

export async function purgeOldRuns(now = new Date()): Promise<void> {
  const before = new Date(now.getTime() - RUN_RETENTION_DAYS * 86_400_000);
  const { error } = await supabaseAdmin()
    .from("cron_runs")
    .delete()
    .lt("started_at", before.toISOString());
  if (error) throw new Error(`purgeOldRuns failed: ${error.message}`);
}
