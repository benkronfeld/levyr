/**
 * Poll decision matrix.
 *
 * Pure module: no environment access, no I/O. Turns a classified message plus
 * its matched enrollment into the exact writes the application layer should
 * make. Idempotency lives here: a message that arrives for a terminal
 * enrollment either does nothing or only re-asserts suppression.
 */

import type { ClassifiedKind } from "@/lib/gmail/types";
import type { EnrollmentStatus } from "@/lib/leads/status";

import type { EnrollmentCandidate, PollAction } from "./types";

export interface DecidePollInput {
  kind: ClassifiedKind;
  matched: EnrollmentCandidate | null;
  /** The matched enrollment's current status, or null when unknown. */
  currentStatus: EnrollmentStatus | null;
  /** The classified sender, used to suppress an unmatched opt-out. */
  senderEmail?: string | null;
}

function noop(): PollAction {
  return {
    event: null,
    enrollment: null,
    suppress: null,
    cancelRemaining: false,
  };
}

function suppression(
  email: string | null | undefined,
  reason: "unsubscribe" | "bounce",
): PollAction["suppress"] {
  const trimmed = (email ?? "").trim();
  return trimmed === "" ? null : { email: trimmed, reason };
}

function decideUnsubscribe(input: DecidePollInput): PollAction {
  const { matched, currentStatus } = input;

  // No enrollment: there is no event or status to write, but an opt-out reply
  // still suppresses the sender so a future sequence can never email them.
  if (matched === null) {
    return {
      ...noop(),
      suppress: suppression(input.senderEmail, "unsubscribe"),
    };
  }

  const suppress = suppression(matched.leadEmail, "unsubscribe");

  // Already stopped: re-assert suppression, but never duplicate the event or
  // the status write. Unknown or completed enrollments keep their status.
  if (
    currentStatus === null ||
    currentStatus === "stopped" ||
    currentStatus === "completed"
  ) {
    return { ...noop(), suppress };
  }

  // Active, replied, or bounced: an explicit opt-out wins and stops the
  // enrollment. (Replies and bounces already stopped sending; `stopped` records
  // the stronger consent signal and future sequences stay suppressed.)
  return {
    event: "unsubscribe",
    enrollment: "stopped",
    suppress,
    cancelRemaining: true,
  };
}

export function decidePollAction(input: DecidePollInput): PollAction {
  const { kind, matched, currentStatus } = input;

  // Our own messages and automatic replies never change anything.
  if (kind === "own" || kind === "ignore") return noop();

  if (kind === "unsubscribe") return decideUnsubscribe(input);

  if (matched === null) return noop();

  if (kind === "reply") {
    // A reply to a completed sequence still counts as engagement; record the
    // event but never reopen or alter the terminal status.
    if (currentStatus === "completed") {
      return {
        event: "reply",
        enrollment: null,
        suppress: null,
        cancelRemaining: false,
      };
    }
    if (currentStatus !== "active") return noop();
    return {
      event: "reply",
      enrollment: "replied",
      suppress: null,
      cancelRemaining: true,
    };
  }

  if (kind === "bounce") {
    if (currentStatus === "completed") {
      return {
        event: "bounce",
        enrollment: null,
        suppress: null,
        cancelRemaining: false,
      };
    }
    if (currentStatus !== "active") return noop();
    return {
      event: "bounce",
      enrollment: "bounced",
      suppress: suppression(matched.leadEmail, "bounce"),
      cancelRemaining: true,
    };
  }

  return noop();
}
