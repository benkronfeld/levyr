/**
 * Pure derived "Current state" for a sequence row. Client-safe: no server-only
 * imports.
 *
 * Precedence (first match wins):
 *   completed                                    -> finished
 *   nothing sent and nothing scheduled           -> not_started
 *   paused_at set                                -> paused
 *   a future scheduled message                   -> next_follow_up (days)
 *   active enrollments but nothing future        -> stalled
 *   anything sent                                -> finished
 *   otherwise                                    -> not_started
 */

import type { CurrentState, SequenceStatus } from "./types";

const DAY_MS = 86_400_000;

/**
 * Whole days until `nextSendAt`, rounded up and never negative. An unparsable
 * timestamp returns 0 (the caller filters invalid scheduled rows anyway).
 */
export function daysUntilSend(nextSendAt: string, now: Date): number {
  const parsed = Date.parse(nextSendAt);
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, Math.ceil((parsed - now.getTime()) / DAY_MS));
}

export interface CurrentStateInput {
  status: SequenceStatus;
  paused_at: string | null;
  /** ISO `scheduled_at` timestamps for messages still `status = 'scheduled'`. */
  scheduled_ats: readonly string[];
  /** Distinct sent message count. */
  sent_count: number;
  active_enrollment_count: number;
  now: Date;
}

/** Derives the table/detail "Current state" from already-loaded counts. */
export function deriveCurrentState(input: CurrentStateInput): CurrentState {
  if (input.status === "completed") return { kind: "finished" };

  if (input.sent_count === 0 && input.scheduled_ats.length === 0) {
    return { kind: "not_started" };
  }

  if (input.paused_at !== null) return { kind: "paused" };

  const nowMs = input.now.getTime();
  let earliestMs: number | null = null;
  let earliestIso: string | null = null;

  for (const scheduledAt of input.scheduled_ats) {
    const parsed = Date.parse(scheduledAt);
    if (Number.isNaN(parsed) || parsed <= nowMs) continue;
    if (earliestMs === null || parsed < earliestMs) {
      earliestMs = parsed;
      earliestIso = scheduledAt;
    }
  }

  if (earliestIso !== null) {
    return {
      kind: "next_follow_up",
      next_send_at: earliestIso,
      days: daysUntilSend(earliestIso, input.now),
    };
  }

  if (input.active_enrollment_count > 0) return { kind: "stalled" };
  if (input.sent_count > 0) return { kind: "finished" };

  return { kind: "not_started" };
}

/** The exact user-facing label for a derived state. */
export function currentStateLabel(state: CurrentState): string {
  switch (state.kind) {
    case "not_started":
      return "Not started";
    case "next_follow_up": {
      const days = state.days ?? 0;
      if (days === 0) return "Next follow-up today";
      return `Next follow-up in ${days} ${days === 1 ? "day" : "days"}`;
    }
    case "paused":
      return "Paused";
    case "stalled":
      return "Stalled";
    case "finished":
      return "Finished";
  }
}
