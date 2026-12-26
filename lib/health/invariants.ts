/**
 * The safety rules, checked over plain rows. Pure and client-safe: it reports
 * and never repairs. Each rule is deliberately lenient where a healthy system
 * could look the same for a moment.
 */

import { zonedParts } from "@/lib/engine/time-window";
import { SEQUENCE_MAX_STEPS } from "@/lib/sequences/schema";

import { OVERDUE_MS, STUCK_AFTER_SEND_MS, STUCK_SENDING_MS } from "./thresholds";
import type { Finding, InvariantCode } from "./types";

/** Matches the claim's two-minute review hold. */
const REVIEW_MS = 2 * 60_000;
/** A brand-new enrollment is given time to get its first message. */
const NEW_ENROLLMENT_MS = 10 * 60_000;

export interface SequenceFacts {
  id: string;
  status: string;
  paused: boolean;
  mailboxId: string | null;
  timeZone: string;
  /** ISO weekdays. */
  windowDays: readonly number[];
  /** "HH:MM" or "HH:MM:SS". */
  windowStart: string;
  windowEnd: string;
  steps: readonly { id: string; position: number }[];
}

export interface EnrollmentFacts {
  /** Only `active` enrollments are listed. */
  id: string;
  sequenceId: string;
  createdAt: string;
  leadEmail: string | null;
}

/** A `scheduled` or `sending` message, or a sent one with after-send pending. */
export interface MessageFacts {
  id: string;
  enrollmentId: string;
  sequenceId: string;
  mailboxId: string | null;
  status: "scheduled" | "sending" | "sent";
  scheduledAt: string;
  nextAttemptAt: string | null;
  claimedAt: string | null;
  sentAt: string | null;
  afterSendPending: boolean;
  toEmail: string | null;
}

export interface SentFacts {
  id: string;
  enrollmentId: string;
  sequenceId: string;
  stepId: string;
  gmailMessageId: string | null;
}

export interface MailboxFacts {
  id: string;
  status: string;
  dailyCap: number;
  /** Sent since the start of today in the Settings timezone. */
  sentToday: number;
  lastSentAt: string | null;
}

export interface InvariantData {
  now: Date;
  /** The Settings timezone, which the daily cap counts in. */
  timeZone: string;
  maxGapSeconds: number;
  enrollments: readonly EnrollmentFacts[];
  sequences: readonly SequenceFacts[];
  messages: readonly MessageFacts[];
  /** Sent steps of the active enrollments that have nothing queued. */
  sentSteps: readonly { enrollmentId: string; stepId: string }[];
  recentSent: readonly SentFacts[];
  /** Reply and bounce events of active enrollments. */
  events: readonly { enrollmentId: string; type: string }[];
  /** Lowercased. */
  bouncedEmails: ReadonlySet<string>;
  mailboxes: readonly MailboxFacts[];
}

const TITLES: Record<InvariantCode, string> = {
  active_after_reply: "A contact replied but the sequence is still active.",
  active_after_bounce: "An email bounced but the sequence is still active.",
  scheduled_to_bounced: "A send is scheduled to an address that bounced.",
  duplicate_send: "The same email appears to have been sent twice.",
  overdue: "A scheduled email is overdue and nothing explains the wait.",
  no_next_message: "An active contact has no next email scheduled.",
  stuck_sending: "An email is stuck while sending.",
  stuck_after_send: "A sent email never scheduled its next step.",
};

function finding(
  code: InvariantCode,
  recordId: string,
  sequenceId: string,
): Finding {
  return {
    code,
    recordId,
    title: TITLES[code],
    href: `/sequences/${sequenceId}/engagement`,
  };
}

function olderThan(value: string, now: Date, ms: number): boolean {
  return now.getTime() - Date.parse(value) >= ms;
}

function activeAfter(
  data: InvariantData,
  type: "reply" | "bounce",
  code: InvariantCode,
): Finding[] {
  const signalled = new Set(
    data.events
      .filter((event) => event.type === type)
      .map((event) => event.enrollmentId),
  );
  return data.enrollments
    .filter((enrollment) => signalled.has(enrollment.id))
    .map((enrollment) => finding(code, enrollment.id, enrollment.sequenceId));
}

export const activeAfterReply = (data: InvariantData): Finding[] =>
  activeAfter(data, "reply", "active_after_reply");

export const activeAfterBounce = (data: InvariantData): Finding[] =>
  activeAfter(data, "bounce", "active_after_bounce");

export function scheduledToBounced(data: InvariantData): Finding[] {
  const enrollments = new Map(data.enrollments.map((row) => [row.id, row]));
  return data.messages
    .filter((message) => {
      if (message.status === "sent") return false;
      const enrollment = enrollments.get(message.enrollmentId);
      if (enrollment === undefined) return false;
      // The send goes to the lead's current address, not the snapshot.
      const address = enrollment.leadEmail ?? message.toEmail ?? "";
      return data.bouncedEmails.has(address.trim().toLowerCase());
    })
    .map((message) =>
      finding("scheduled_to_bounced", message.id, message.sequenceId),
    );
}

export function duplicateSends(data: InvariantData): Finding[] {
  const seen = new Set<string>();
  const findings: Finding[] = [];
  // Sorted so the same row is named on every run.
  const sent = [...data.recentSent].sort((a, b) => a.id.localeCompare(b.id));
  for (const message of sent) {
    const keys = [`step:${message.enrollmentId}:${message.stepId}`];
    if (message.gmailMessageId !== null) {
      keys.push(`gmail:${message.gmailMessageId}`);
    }
    if (keys.some((key) => seen.has(key))) {
      findings.push(
        finding("duplicate_send", message.id, message.sequenceId),
      );
    }
    for (const key of keys) seen.add(key);
  }
  return findings;
}

function secondsOfDay(value: string): number {
  const [hours, minutes, seconds] = value.split(":").map(Number);
  return (hours ?? 0) * 3600 + (minutes ?? 0) * 60 + (seconds ?? 0);
}

function localSeconds(now: Date, timeZone: string) {
  const parts = zonedParts(now, timeZone);
  return {
    isoWeekday: parts.isoWeekday,
    seconds: parts.hour * 3600 + parts.minute * 60 + parts.second,
  };
}

/**
 * A message is overdue only after the claim could have taken it for the whole
 * tolerance: due, past its review hold and retry time, inside today's window,
 * on a mailbox that is active, under its cap and not otherwise sending.
 */
export function overdue(data: InvariantData): Finding[] {
  const { now } = data;
  const enrollments = new Set(data.enrollments.map((row) => row.id));
  const sequences = new Map(data.sequences.map((row) => [row.id, row]));
  const mailboxes = new Map(data.mailboxes.map((row) => [row.id, row]));
  const sinceMidnightMs = localSeconds(now, data.timeZone).seconds * 1000;
  // A backlog waits its turn behind the gap; only a silent mailbox is late.
  const quietMs = OVERDUE_MS + data.maxGapSeconds * 1000;
  const busy = new Set(
    data.messages
      .filter(
        (message) =>
          message.status === "sending" &&
          message.claimedAt !== null &&
          !olderThan(message.claimedAt, now, STUCK_SENDING_MS),
      )
      .map((message) => message.mailboxId),
  );

  return data.messages
    .filter((message) => {
      if (message.status !== "scheduled") return false;
      if (!enrollments.has(message.enrollmentId)) return false;
      const sequence = sequences.get(message.sequenceId);
      if (
        sequence === undefined ||
        sequence.status !== "active" ||
        sequence.paused
      ) {
        return false;
      }

      const mailboxId = message.mailboxId ?? sequence.mailboxId;
      const mailbox = mailboxId === null ? null : mailboxes.get(mailboxId);
      if (mailbox) {
        if (mailbox.status !== "active") return false;
        if (mailbox.sentToday >= mailbox.dailyCap) return false;
        if (
          mailbox.lastSentAt !== null &&
          !olderThan(mailbox.lastSentAt, now, quietMs)
        ) {
          return false;
        }
        if (busy.has(mailbox.id)) return false;
      }

      const local = localSeconds(now, sequence.timeZone);
      if (!sequence.windowDays.includes(local.isoWeekday)) return false;
      if (local.seconds >= secondsOfDay(sequence.windowEnd)) return false;

      const waited = Math.min(
        now.getTime() - Date.parse(message.scheduledAt) - REVIEW_MS,
        message.nextAttemptAt === null
          ? Infinity
          : now.getTime() - Date.parse(message.nextAttemptAt),
        (local.seconds - secondsOfDay(sequence.windowStart)) * 1000,
        sinceMidnightMs,
      );
      return waited >= OVERDUE_MS;
    })
    .map((message) => finding("overdue", message.id, message.sequenceId));
}

export function noNextMessage(data: InvariantData): Finding[] {
  const sequences = new Map(data.sequences.map((row) => [row.id, row]));
  const queued = new Set(
    data.messages
      .filter((row) => row.status !== "sent" || row.afterSendPending)
      .map((row) => row.enrollmentId),
  );
  const sent = new Set(
    data.sentSteps.map((row) => `${row.enrollmentId}:${row.stepId}`),
  );

  return data.enrollments
    .filter((enrollment) => {
      if (queued.has(enrollment.id)) return false;
      if (!olderThan(enrollment.createdAt, data.now, NEW_ENROLLMENT_MS)) {
        return false;
      }
      const sequence = sequences.get(enrollment.sequenceId);
      if (sequence === undefined || sequence.status !== "active") return false;
      // Every sendable step already sent: finished, not stalled.
      return sequence.steps.some(
        (step) =>
          step.position < SEQUENCE_MAX_STEPS &&
          !sent.has(`${enrollment.id}:${step.id}`),
      );
    })
    .map((enrollment) =>
      finding("no_next_message", enrollment.id, enrollment.sequenceId),
    );
}

export function stuckSending(data: InvariantData): Finding[] {
  return data.messages
    .filter(
      (message) =>
        message.status === "sending" &&
        // A claim time is always set; without one nothing would reconcile it.
        (message.claimedAt === null ||
          olderThan(message.claimedAt, data.now, STUCK_SENDING_MS)),
    )
    .map((message) =>
      finding("stuck_sending", message.id, message.sequenceId),
    );
}

export function stuckAfterSend(data: InvariantData): Finding[] {
  return data.messages
    .filter(
      (message) =>
        message.status === "sent" &&
        message.afterSendPending &&
        message.sentAt !== null &&
        olderThan(message.sentAt, data.now, STUCK_AFTER_SEND_MS),
    )
    .map((message) =>
      finding("stuck_after_send", message.id, message.sequenceId),
    );
}

export function findInvariants(data: InvariantData): Finding[] {
  return [
    activeAfterReply,
    activeAfterBounce,
    scheduledToBounced,
    duplicateSends,
    overdue,
    noNextMessage,
    stuckSending,
    stuckAfterSend,
  ].flatMap((check) => check(data));
}
