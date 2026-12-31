/** When the two-day checks run and when they are late. Pure and client-safe. */

import { TWO_DAY_MIN_GAP_MS, TWO_DAY_STALE_MS } from "@/lib/health/thresholds";

/**
 * Whether a scheduled run should happen. Pass the last *scheduled* run: a
 * manual one must not push the next past the stale limit.
 */
export function isDue(lastScheduledAt: string | null, now: Date): boolean {
  if (lastScheduledAt === null) return true;
  return now.getTime() - Date.parse(lastScheduledAt) >= TWO_DAY_MIN_GAP_MS;
}

/** Whether the heartbeat is missing. Pass the last run of either trigger. */
export function isStale(lastRunAt: string | null, now: Date): boolean {
  if (lastRunAt === null) return false;
  return now.getTime() - Date.parse(lastRunAt) > TWO_DAY_STALE_MS;
}

export function nextDueAt(lastScheduledAt: string | null): string | null {
  if (lastScheduledAt === null) return null;
  return new Date(
    Date.parse(lastScheduledAt) + TWO_DAY_MIN_GAP_MS,
  ).toISOString();
}
