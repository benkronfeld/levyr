import "server-only";

import { env } from "@/lib/env";
import { appOrigin, sendPendingAlerts } from "@/lib/health/alerts";
import { recordAppError } from "@/lib/health/record";
import { TWO_DAY_CHECK_TIMEOUT_MS } from "@/lib/health/thresholds";
import { resolveAppErrorsByKey } from "@/lib/supabase/app-errors";
import {
  getLastRunAt,
  getLatestHealthRun,
  insertHealthRun,
  purgeOldHealthResults,
} from "@/lib/supabase/health-checks";

import { twoDayChecks } from "./checks";
import { nextDueAt } from "./schedule";
import type {
  Check,
  CheckContext,
  CheckOutcome,
  CheckResult,
  RunTrigger,
  TwoDayReport,
} from "./types";

const DETAIL_LIMIT = 300;
const STALE_KEY = "healthcheck:stale";

const failed = (detail: string): CheckOutcome => ({ status: "fail", detail });

/** A throw or a hang is a `fail`. A caught message is never kept or logged. */
async function runCheck(
  check: Check,
  context: CheckContext,
): Promise<CheckResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let outcome: CheckOutcome;
  try {
    outcome = await Promise.race([
      check.run(context),
      new Promise<CheckOutcome>((resolve) => {
        timer = setTimeout(
          () => resolve(failed("The check timed out.")),
          TWO_DAY_CHECK_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (error) {
    console.error(
      `two-day check ${check.target}_${check.key} failed:`,
      error instanceof Error ? error.name : "unknown error",
    );
    outcome = failed("The check could not be completed.");
  } finally {
    clearTimeout(timer);
  }
  return {
    target: check.target,
    key: check.key,
    label: check.label,
    status: outcome.status,
    detail: outcome.detail.slice(0, DETAIL_LIMIT),
  };
}

/** Neither a failed cleanup nor a failed alert undoes a stored run. */
async function bestEffort(name: string, step: () => Promise<void>) {
  try {
    await step();
  } catch (error) {
    console.error(
      `two-day ${name} failed:`,
      error instanceof Error ? error.name : "unknown error",
    );
  }
}

/** One open error for each warn or fail; the passing ones are closed. */
async function recordProblems(results: readonly CheckResult[]): Promise<void> {
  const passing = [STALE_KEY];
  const problems: Promise<void>[] = [];
  for (const result of results) {
    // A warning and a failure are separate errors, so a check that worsens is
    // emailed again.
    const warnKey = `healthcheck:${result.target}:${result.key}`;
    const failKey = `${warnKey}:fail`;
    if (result.status === "pass") {
      passing.push(warnKey, failKey);
      continue;
    }
    const dedupeKey = result.status === "fail" ? failKey : warnKey;
    passing.push(result.status === "fail" ? warnKey : failKey);
    const where = result.target === "demo" ? "Demo" : "App";
    const what = result.status === "fail" ? "failed" : "needs attention";
    problems.push(
      recordAppError({
        scope: "healthcheck",
        code: `${result.target}_${result.key}`,
        message: `${where} check ${what}: ${result.label}.`,
        dedupeKey,
      }),
    );
  }
  await Promise.all([
    ...problems,
    bestEffort("resolve", () => resolveAppErrorsByKey(passing)),
  ]);
}

/**
 * Runs every check, stores the run and alerts on what is wrong. Throws only
 * when the run cannot be read or stored.
 */
export async function runTwoDayChecks(
  trigger: RunTrigger,
  now: Date = new Date(),
): Promise<CheckResult[]> {
  const context: CheckContext = {
    now,
    appOrigin: appOrigin().replace(/\/+$/, ""),
    // Already an origin; empty only if misconfigured, which fails the demo checks.
    demoOrigin: env.demoUrl() ?? "",
    lastRunAt: await getLastRunAt(),
  };
  const results = await Promise.all(
    twoDayChecks.map((check) => runCheck(check, context)),
  );

  await insertHealthRun(crypto.randomUUID(), trigger, results);
  await recordProblems(results);
  await bestEffort("purge", () => purgeOldHealthResults(now));
  await bestEffort("alerts", () => sendPendingAlerts());
  return results;
}

/** The last run as the Health page shows it, in the registry's order. */
export async function loadTwoDayReport(): Promise<TwoDayReport> {
  const [latest, lastScheduledAt] = await Promise.all([
    getLatestHealthRun(),
    getLastRunAt("scheduled"),
  ]);
  const id = (check: { target: string; key: string }) =>
    `${check.target}:${check.key}`;
  const known = new Map(
    twoDayChecks.map((check, order) => [
      id(check),
      { label: check.label, order },
    ]),
  );
  const order = (check: CheckResult) =>
    known.get(id(check))?.order ?? known.size;

  return {
    lastRunAt: latest?.checkedAt ?? null,
    nextDueAt: nextDueAt(lastScheduledAt),
    results: (latest?.results ?? [])
      .map((result) => ({
        ...result,
        label: known.get(id(result))?.label ?? result.key.replace(/_/g, " "),
      }))
      .sort((a, b) => order(a) - order(b)),
  };
}
