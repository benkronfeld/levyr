/**
 * Why an unsent message has not been sent. Pure and client-safe.
 *
 * Mirrors the conditions of `claim_due_message()` (latest definition:
 * supabase/migrations/20261202140000_message_review_window_end.sql), plus the
 * recipient checks preflight makes before a send. It only describes the queue;
 * it never decides what sends.
 */

import { zonedParts } from "@/lib/engine/time-window";
import type { QueueState, QueueStatus } from "@/lib/sequences/queue-types";

/** Matches the claim's two-minute review window. */
const REVIEW_MS = 2 * 60_000;
/** Matches `STUCK_AFTER_MINUTES` in lib/engine/reconcile.ts. */
const STUCK_MS = 10 * 60_000;
const ERROR_MAX = 200;

/** Plain sentences for the error codes the engine stores on failed rows. */
const FAILURE_REASONS: Record<string, string> = {
  send_unconfirmed: "The send could not be confirmed, so it was not retried.",
  send_rejected: "Gmail rejected the message.",
  retry_exhausted: "Every send attempt failed.",
  invalid_recipient: "The recipient address is not valid.",
  mailbox_not_found: "The sending mailbox no longer exists.",
  thread_anchor_missing: "There is no earlier email to reply to.",
  build_failed: "The email could not be built.",
  render_failed: "The email could not be rendered.",
  render_empty_subject: "The email has no subject.",
  render_empty_body: "The email has no body.",
  follow_up_limit: "The follow-up limit was reached.",
};

export interface QueueMailboxInput {
  status: string;
  nextSendNotBefore: string | null;
  dailyCap: number;
  /** Sent rows since the start of today in the Settings timezone. */
  sentToday: number;
}

export interface QueueStateInput {
  status: QueueStatus;
  error: string | null;
  claimedAt: string | null;
  scheduledAt: string;
  nextAttemptAt: string | null;
  enrollmentStatus: string;
  hasLead: boolean;
  /** The live lead email, never the `to_email` snapshot. */
  leadEmail: string | null;
  sequenceStatus: string;
  sequencePaused: boolean;
  /** The message's mailbox, else the sequence's; null when neither exists. */
  mailbox: QueueMailboxInput | null;
  /** The sequence's send window. */
  timezone: string;
  windowDays: readonly number[];
  /** "HH:MM" or "HH:MM:SS". */
  windowStart: string;
  /** "HH:MM" or "HH:MM:SS"; end-exclusive. */
  windowEnd: string;
}

export interface QueueDescription {
  state: QueueState;
  reason: string;
}

function describe(state: QueueState, reason: string): QueueDescription {
  return { state, reason };
}

/** Stored error text as one short sentence, or null when there is none. */
function errorSentence(error: string | null): string | null {
  const text = (error ?? "").replace(/\s+/g, " ").trim();
  if (text === "") return null;
  const known = Object.hasOwn(FAILURE_REASONS, text)
    ? FAILURE_REASONS[text]
    : undefined;
  if (known !== undefined) return known;
  const short =
    text.length > ERROR_MAX ? `${text.slice(0, ERROR_MAX - 1)}…` : text;
  return /[.!?…]$/.test(short) ? short : `${short}.`;
}

function secondsOfDay(value: string): number {
  const [hours, minutes, seconds] = value.split(":").map(Number);
  return (hours ?? 0) * 3600 + (minutes ?? 0) * 60 + (seconds ?? 0);
}

/** Why the claim cannot take the row as things stand, or null. */
function blockedReason(input: QueueStateInput): string | null {
  if (input.enrollmentStatus !== "active") {
    return "The contact's enrollment is no longer active.";
  }
  if (!input.hasLead) return "The contact was deleted.";
  if ((input.leadEmail ?? "").trim() === "") {
    return "The contact has no email address.";
  }
  if (input.sequenceStatus !== "active") return "The signal is not active.";
  if (input.sequencePaused) return "The signal is paused.";
  if (input.mailbox === null) return "No mailbox is assigned.";
  if (input.mailbox.status === "paused") return "The mailbox is paused.";
  if (input.mailbox.status !== "active") return "The mailbox is disconnected.";
  return null;
}

export function describeQueueState(
  input: QueueStateInput,
  now: Date,
): QueueDescription {
  const nowMs = now.getTime();

  if (input.status === "failed") {
    return describe(
      "failed",
      errorSentence(input.error) ?? "The send failed.",
    );
  }

  if (input.status === "sending") {
    const stuck =
      input.claimedAt !== null &&
      Date.parse(input.claimedAt) < nowMs - STUCK_MS;
    return describe(
      "sending",
      stuck
        ? "Awaiting reconciliation with Gmail before anything else happens."
        : "Sending now.",
    );
  }

  const blocked = blockedReason(input);
  // The null check repeats the one in blockedReason to narrow the type.
  if (blocked !== null || input.mailbox === null) {
    return describe("blocked", blocked ?? "No mailbox is assigned.");
  }
  const mailbox = input.mailbox;

  if (
    input.nextAttemptAt !== null &&
    Date.parse(input.nextAttemptAt) > nowMs
  ) {
    const error = errorSentence(input.error);
    return describe(
      "held",
      error === null
        ? "Waiting to retry after a failed attempt."
        : `Waiting to retry. Last error: ${error}`,
    );
  }

  const scheduledMs = Date.parse(input.scheduledAt);
  if (scheduledMs > nowMs) return describe("upcoming", "Not due yet.");

  if (mailbox.sentToday >= mailbox.dailyCap) {
    return describe(
      "held",
      `The mailbox reached its daily limit (${mailbox.sentToday}/${mailbox.dailyCap}).`,
    );
  }

  const local = zonedParts(now, input.timezone);
  if (!input.windowDays.includes(local.isoWeekday)) {
    return describe("held", "Today is not one of the signal's send days.");
  }
  // Whole seconds compare the same way as the claim, since window bounds are
  // whole seconds.
  const time = local.hour * 3600 + local.minute * 60 + local.second;
  const end = secondsOfDay(input.windowEnd);
  if (time < secondsOfDay(input.windowStart) || time >= end) {
    return describe("held", "Outside the signal's send window.");
  }

  if (
    mailbox.nextSendNotBefore !== null &&
    Date.parse(mailbox.nextSendNotBefore) > nowMs
  ) {
    return describe("held", "Waiting for the gap between the mailbox's sends.");
  }

  // The review wait is skipped when the window closes within two minutes.
  const exactTime = time + now.getUTCMilliseconds() / 1000;
  if (scheduledMs > nowMs - REVIEW_MS && end - exactTime > REVIEW_MS / 1000) {
    return describe("held", "In the two-minute review window before sending.");
  }

  return describe("due", "Waiting for the next tick.");
}
