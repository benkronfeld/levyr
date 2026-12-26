import "server-only";

import type { ReconcileResult, ResumeAfterSendResult } from "@/lib/engine/reconcile";
import type { SendOutcome } from "@/lib/engine/types";
import {
  finishCronRun,
  insertCronRun,
  purgeOldRuns,
} from "@/lib/supabase/cron-runs";

import { runHealthChecks } from "./checks";
import { recordAppError } from "./record";
import type { JobName } from "./types";

/** The longest any one heartbeat write may hold up a job's response. */
const WRITE_TIMEOUT_MS = 3_000;
// Covers the checks and the alert email they may send.
const CHECKS_TIMEOUT_MS = 32_000;
/** Heartbeat work stops here, inside the routes' `maxDuration = 60`. */
const DEADLINE_MS = 50_000;

export interface JobReport<T> {
  value: T;
  outcome: "ok" | "error";
  counters: Record<string, number>;
  errorCode: string | null;
}

/** Best effort and time-boxed: resolves to null on failure or timeout. */
async function bounded<T>(
  operation: () => Promise<T>,
  ms: number,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } catch (error) {
    console.error(
      "heartbeat step failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Wraps one cron job in a `cron_runs` row and runs the health checks after it.
 * The start row is written alongside the job, so it never delays a send or a
 * poll. Returns the job's value, or rethrows what the job threw.
 */
export async function runWithHeartbeat<T>(
  job: JobName,
  work: () => Promise<JobReport<T>>,
): Promise<T> {
  const deadline = Date.now() + DEADLINE_MS;
  const started = bounded(() => insertCronRun(job), WRITE_TIMEOUT_MS);

  const finish = async (
    result: Omit<JobReport<T>, "value">,
  ): Promise<void> => {
    const id = await started;
    if (id !== null) {
      await bounded(
        () =>
          finishCronRun(id, {
            outcome: result.outcome,
            counters: result.counters,
            errorCode: result.errorCode,
          }),
        WRITE_TIMEOUT_MS,
      );
    }
    // Once an hour is plenty; the poll runs every five minutes.
    if (job === "poll" && new Date().getUTCMinutes() < 5) {
      await bounded(() => purgeOldRuns(), WRITE_TIMEOUT_MS);
    }
    const remaining = Math.min(CHECKS_TIMEOUT_MS, deadline - Date.now());
    if (remaining > 0) await bounded(() => runHealthChecks(job), remaining);
  };

  let report: JobReport<T>;
  try {
    report = await work();
  } catch (error) {
    const code = `${job}_failed`;
    // Logged first, so the checks below can see it.
    await bounded(
      () =>
        recordAppError({
          scope: job,
          code,
          message:
            job === "tick"
              ? "The sending job failed."
              : "The reply checking job failed.",
        }),
      WRITE_TIMEOUT_MS,
    );
    await finish({ outcome: "error", counters: {}, errorCode: code });
    throw error;
  }

  await finish(report);
  return report.value;
}

export function tickCounters(input: {
  reconciled: ReconcileResult;
  resumed: ResumeAfterSendResult;
  outcome: SendOutcome | null;
}): Record<string, number> {
  const counters: Record<string, number> = {
    claimed: input.outcome === null ? 0 : 1,
    reconciled: input.reconciled.reconciled,
    reconcile_failed: input.reconciled.failed,
    reconcile_pending: input.reconciled.pending,
    resumed: input.resumed.resumed,
    resume_pending: input.resumed.pending,
  };
  if (input.outcome !== null) counters[input.outcome.status] = 1;
  return counters;
}

/**
 * The poll answers 200 even when mailboxes fail, so its outcome comes from the
 * per-mailbox results: it is an error when none of them could be checked.
 */
export function pollReport(
  results: readonly {
    ok: boolean;
    inspected?: number;
    replied?: number;
    bounced?: number;
    applied?: number;
  }[],
): Omit<JobReport<never>, "value"> {
  const counters = {
    mailboxes: results.length,
    failed: 0,
    inspected: 0,
    replied: 0,
    bounced: 0,
    applied: 0,
  };
  for (const result of results) {
    if (!result.ok) counters.failed += 1;
    counters.inspected += result.inspected ?? 0;
    counters.replied += result.replied ?? 0;
    counters.bounced += result.bounced ?? 0;
    counters.applied += result.applied ?? 0;
  }
  const allFailed = results.length > 0 && counters.failed === results.length;
  return {
    outcome: allFailed ? "error" : "ok",
    counters,
    errorCode: allFailed ? "all_mailboxes_failed" : null,
  };
}
