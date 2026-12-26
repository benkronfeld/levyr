/**
 * Rolling stats windows and their trend buckets in the Settings timezone. Pure
 * and client-safe.
 *
 * Every window ends today: the past 7 days, the past 30 days, or the past 12
 * months. The year window starts on the first of the month 11 months ago, so
 * its totals cover exactly its 12 monthly buckets.
 *
 * Instants are bucketed by their civil date in the zone, so DST days of 23 or
 * 25 hours need no special handling. Instants are only computed for the lower
 * bounds of database queries.
 */

import { startOfZonedDay, zonedParts } from "@/lib/engine/time-window";
import type { DashboardView } from "@/lib/dashboard/types";

const BUCKET_COUNTS: Record<DashboardView, number> = {
  week: 7,
  month: 30,
  year: 12,
};

const HOUR_MS = 3_600_000;

export interface DashboardPeriod {
  /** Today's civil date, `YYYY-MM-DD`. */
  today: string;
  /** First civil day of each trend bucket, oldest first, current last. */
  bucketStarts: string[];
  /** The instant the window (its oldest bucket) began. */
  since: Date;
}

/** `Date.UTC` normalizes out-of-range days and months. */
function civil(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

/** The civil date of an instant in a timezone, `YYYY-MM-DD`. */
export function civilDate(instant: Date, timeZone: string): string {
  const { year, month, day } = zonedParts(instant, timeZone);
  return civil(year, month, day);
}

/** The first civil day of the bucket `back` buckets before the instant's. */
function bucketStart(
  view: DashboardView,
  instant: Date,
  timeZone: string,
  back: number,
): string {
  const { year, month, day } = zonedParts(instant, timeZone);
  if (view === "year") return civil(year, month - back, 1);
  return civil(year, month, day - back);
}

/** The key of the bucket an instant falls in. */
export function bucketStartOf(
  view: DashboardView,
  instant: Date,
  timeZone: string,
): string {
  return bucketStart(view, instant, timeZone, 0);
}

/** The instant a civil day began in a timezone. */
export function startOfCivilDay(date: string, timeZone: string): Date {
  const noon = Date.parse(`${date}T12:00:00Z`);
  // Noon UTC is already the next or previous day in far-off zones.
  const shift =
    Date.parse(`${civilDate(new Date(noon), timeZone)}T12:00:00Z`) - noon;
  let start = startOfZonedDay(new Date(noon - shift), timeZone);
  // Where DST skips midnight, the day begins an hour later.
  while (civilDate(start, timeZone) < date) {
    start = new Date(start.getTime() + HOUR_MS);
  }
  return start;
}

export function dashboardPeriod(
  view: DashboardView,
  now: Date,
  timeZone: string,
): DashboardPeriod {
  const count = BUCKET_COUNTS[view];
  const bucketStarts = Array.from({ length: count }, (_, index) =>
    bucketStart(view, now, timeZone, count - 1 - index),
  );
  return {
    today: civilDate(now, timeZone),
    bucketStarts,
    since: startOfCivilDay(bucketStarts[0], timeZone),
  };
}
