/** Every reliability threshold, in one place. Client-safe. */

export const JOB_THRESHOLDS_MS = {
  tick: { warn: 5 * 60_000, alert: 10 * 60_000 },
  poll: { warn: 15 * 60_000, alert: 30 * 60_000 },
} as const;

/** A `sending` row older than this is stuck (reconciliation runs at 10). */
export const STUCK_SENDING_MS = 20 * 60_000;
export const STUCK_AFTER_SEND_MS = 20 * 60_000;
/** A scheduled message this far past due, with no allowed reason to wait. */
export const OVERDUE_MS = 30 * 60_000;
export const ALERT_REPEAT_MS = 6 * 60 * 60_000;
/** This many failed messages inside the window is a repeated send failure. */
export const SEND_FAILURE_COUNT = 3;
export const SEND_FAILURE_WINDOW_MS = 60 * 60_000;
export const RUN_RETENTION_DAYS = 30;
/**
 * An invariant finding must still be open this long after it was first seen
 * before it alerts, so a race between two jobs never emails anyone.
 */
export const ALERT_CONFIRM_MS = 3 * 60_000;

/** Two-day checks (M21): a scheduled run is skipped until this long after the last one. */
export const TWO_DAY_MIN_GAP_MS = 47 * 60 * 60_000;
/** No completed run for this long is a stale heartbeat. */
export const TWO_DAY_STALE_MS = 50 * 60 * 60_000;
export const TWO_DAY_CHECK_TIMEOUT_MS = 10_000;
export const TWO_DAY_RETENTION_DAYS = 90;
/** Spend warns at this share of its budget. */
export const SPEND_WARN_SHARE = 0.8;
