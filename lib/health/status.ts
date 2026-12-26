/** Job state from its newest runs. Pure and client-safe. */

import { JOB_THRESHOLDS_MS } from "./thresholds";
import type { CronRun, JobName, JobState, JobStatus } from "./types";

function jobState(
  job: JobName,
  lastSuccess: CronRun | null,
  lastFailure: CronRun | null,
  now: Date,
): JobState {
  // Runs that only ever failed are an outage, not a job that has yet to run.
  if (lastSuccess === null) return lastFailure === null ? "never" : "alert";

  const age =
    now.getTime() -
    Date.parse(lastSuccess.finishedAt ?? lastSuccess.startedAt);
  if (age >= JOB_THRESHOLDS_MS[job].alert) return "alert";
  return age >= JOB_THRESHOLDS_MS[job].warn ? "warning" : "ok";
}

export function jobStatus(
  job: JobName,
  lastSuccess: CronRun | null,
  lastFailure: CronRun | null,
  now: Date,
): JobStatus {
  return {
    job,
    state: jobState(job, lastSuccess, lastFailure, now),
    lastSuccess,
    lastFailure,
  };
}
