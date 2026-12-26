/**
 * Poll decision matrix.
 *
 * Pure module: no environment access, no I/O. Turns a classified message plus
 * its matched enrollment into the exact writes the application layer should
 * make. Only an active enrollment changes status; events are deduplicated by
 * the source message id when written.
 */

import type { ClassifiedKind } from "@/lib/gmail/types";
import type { EnrollmentStatus } from "@/lib/leads/status";

import type { EnrollmentCandidate, PollAction } from "./types";

export interface DecidePollInput {
  kind: ClassifiedKind;
  matched: EnrollmentCandidate | null;
  /** The matched enrollment's current status, or null when unknown. */
  currentStatus: EnrollmentStatus | null;
}

function noop(): PollAction {
  return {
    event: null,
    enrollment: null,
    cancelRemaining: false,
  };
}

export function decidePollAction(input: DecidePollInput): PollAction {
  const { kind, matched, currentStatus } = input;

  // Our own messages and automatic replies never change anything.
  if (kind === "own" || kind === "ignore") return noop();

  if (matched === null || currentStatus === null) return noop();

  // A terminal status is never changed, but the signal is still recorded so the
  // Inbox shows later replies and a bounced address stays blocked.
  if (currentStatus !== "active") {
    return { event: kind, enrollment: null, cancelRemaining: false };
  }

  return {
    event: kind,
    enrollment: kind === "reply" ? "replied" : "bounced",
    cancelRemaining: true,
  };
}
