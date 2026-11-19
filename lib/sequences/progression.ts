/**
 * Pure derivation for the all-sequences progression bar. Client-safe.
 */

import type { SequenceProgression } from "./types";

/**
 * Fill percentage for each step segment of the progression bar.
 *
 * A finished sequence fills every segment. That matters for a run that ended
 * early: when every contact replied, bounced, or unsubscribed, the remaining
 * steps' messages are cancelled and never counted, so the trailing segments
 * would otherwise stay empty and the bar would stop in the middle even though
 * nothing is left to send and the row reads Finished.
 *
 * While a run is still going, each segment shows its own share of sent work:
 * `sent / (sent + scheduled)`.
 */
export function progressionSegments(
  progression: SequenceProgression,
): number[] {
  if (progression.complete) {
    return progression.steps.map(() => 100);
  }

  return progression.steps.map((step) => {
    if (step.total === 0) return 0;
    return Math.round((Math.min(step.sent, step.total) / step.total) * 100);
  });
}
