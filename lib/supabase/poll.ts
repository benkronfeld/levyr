import "server-only";

import type { SpikeCandidate } from "@/lib/gmail/types";
import type { EnrollmentStatus } from "@/lib/leads/status";
import type { EnrollmentCandidate, PollAction } from "@/lib/poll/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  endEnrollmentIfActive,
  getActiveEnrollmentForLeadEmail,
} from "@/lib/supabase/enrollments";
import {
  cancelRemainingMessages,
  getSentMessagesForPoll,
  type PollSentMessage,
} from "@/lib/supabase/messages";
import { isUniqueViolation } from "@/lib/supabase/pg-errors";
import { listSpikeSends } from "@/lib/supabase/spike-sends";

const POLL_WINDOW_DAYS = 60;
const SPIKE_LIMIT = 200;
const ENROLLMENT_CHUNK = 200;
/** PostgREST caps a response at 1,000 rows; the inbox-id read pages past it. */
const MANUAL_REPLY_PAGE_SIZE = 1_000;

export type PollEventType = "reply" | "bounce";

/** Everything one mailbox poll needs to classify and match new messages. */
export interface PollContext {
  /** Sent sequence messages with enrollment/lead context for matching. */
  candidates: EnrollmentCandidate[];
  /** The newest spike sends, so the M0 console keeps matching. */
  spikeCandidates: SpikeCandidate[];
  /** Gmail message ids we sent; classification must never count these. */
  ownMessageIds: Set<string>;
  /** Gmail thread ids we started; a message in one is a reply. */
  knownThreadIds: Set<string>;
}

export interface InsertEventInput {
  messageId?: string | null;
  enrollmentId?: string | null;
  type: PollEventType;
  snippet?: string | null;
  sourceMessageId: string;
  /** The message's own arrival time; the DB default (`now()`) when null. */
  occurredAt?: string | null;
}

/** The classified message fields the application layer needs to write. */
export interface PollClassification {
  sourceMessageId: string;
  snippet?: string | null;
  occurredAt?: string | null;
}

export interface AppliedPollAction {
  /** True only when this call inserted a new event row. */
  eventInserted: boolean;
  /** The enrollment status after the action, or null when unchanged/unknown. */
  enrollmentStatus: EnrollmentStatus | null;
  /** Scheduled messages cancelled by this call. */
  cancelled: number;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

/**
 * Loads the sent messages for one mailbox (60 days, and any age while the
 * enrollment is active) plus the newest spike
 * sends, then hydrates the enrollment status the sent-message query does not
 * carry. The sets feed `classifyMessage` so our own mail is never a reply.
 */
export async function getPollContext(mailboxId: string): Promise<PollContext> {
  const [recent, active, spikes, manualReplyIds] = await Promise.all([
    getSentMessagesForPoll(mailboxId, POLL_WINDOW_DAYS),
    getSentMessagesOfActiveEnrollments(mailboxId),
    listSpikeSends(undefined, SPIKE_LIMIT),
    getManualReplyMessageIds(mailboxId),
  ]);
  const sent = [
    ...new Map([...recent, ...active].map((message) => [message.id, message])).values(),
  ];

  const statuses = await getEnrollmentStatuses(
    [...new Set(sent.map((message) => message.enrollment_id))],
  );

  const candidates: EnrollmentCandidate[] = [];
  for (const message of sent) {
    const status = statuses.get(message.enrollment_id);
    if (status === undefined) continue;

    candidates.push({
      messageId: message.id,
      enrollmentId: message.enrollment_id,
      sequenceId: message.sequence_id,
      threadId: message.thread_id,
      rfc822MessageId: message.rfc822_message_id,
      renderedSubject: message.rendered_subject,
      sentAt: message.sent_at,
      enrollmentStatus: status,
      leadEmail: message.lead_email,
      leadName: message.lead_full_name,
    });
  }

  const spikeCandidates: SpikeCandidate[] = spikes.map((spike) => ({
    id: spike.id,
    to_email: spike.to_email,
    subject: spike.subject,
    rfc822_message_id: spike.rfc822_message_id,
    thread_id: spike.thread_id,
    created_at: spike.created_at,
  }));

  const ownMessageIds = new Set<string>();
  for (const message of sent) {
    if (message.gmail_message_id) ownMessageIds.add(message.gmail_message_id);
  }
  for (const spike of spikes) {
    if (spike.gmail_message_id) ownMessageIds.add(spike.gmail_message_id);
  }
  // Defence in depth: the classifier already treats a SENT-labelled mail from
  // one of our mailboxes as `own`, but a reply sent from the Inbox is ours too.
  for (const id of manualReplyIds) ownMessageIds.add(id);

  const knownThreadIds = new Set<string>();
  for (const message of sent) {
    if (message.thread_id) knownThreadIds.add(message.thread_id);
  }
  for (const spike of spikes) {
    if (spike.thread_id) knownThreadIds.add(spike.thread_id);
  }

  return { candidates, spikeCandidates, ownMessageIds, knownThreadIds };
}

/** Sent messages of every active enrollment, however old the send is. */
async function getSentMessagesOfActiveEnrollments(
  mailboxId: string,
): Promise<PollSentMessage[]> {
  const ids: string[] = [];
  for (let from = 0; ; from += MANUAL_REPLY_PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("enrollments")
      .select("id")
      .eq("status", "active")
      .order("id", { ascending: true })
      .range(from, from + MANUAL_REPLY_PAGE_SIZE - 1);

    if (error) throw repositoryError("getPollContext", error.message);

    const page = (data ?? []) as unknown as { id: string }[];
    ids.push(...page.map((row) => row.id));
    if (page.length < MANUAL_REPLY_PAGE_SIZE) break;
  }

  const messages: PollSentMessage[] = [];
  for (let start = 0; start < ids.length; start += ENROLLMENT_CHUNK) {
    const chunk = ids.slice(start, start + ENROLLMENT_CHUNK);
    for (let from = 0; ; from += MANUAL_REPLY_PAGE_SIZE) {
      const { data, error } = await supabaseAdmin()
        .from("messages")
        .select(
          "id,enrollment_id,thread_id,gmail_message_id,rfc822_message_id," +
            "rendered_subject,to_email,sent_at," +
            "enrollments!inner(sequence_id,lead_id,leads!inner(full_name,email))",
        )
        .eq("mailbox_id", mailboxId)
        .eq("status", "sent")
        .in("enrollment_id", chunk)
        .order("id", { ascending: true })
        .range(from, from + MANUAL_REPLY_PAGE_SIZE - 1);

      if (error) throw repositoryError("getPollContext", error.message);

      const page = (data ?? []) as unknown as (Omit<
        PollSentMessage,
        "sequence_id" | "lead_id" | "lead_email" | "lead_full_name"
      > & {
        enrollments: {
          sequence_id: string;
          lead_id: string;
          leads: { full_name: string; email: string | null } | null;
        } | null;
      })[];
      for (const { enrollments, ...row } of page) {
        if (!enrollments?.leads) continue;
        messages.push({
          ...row,
          sequence_id: enrollments.sequence_id,
          lead_id: enrollments.lead_id,
          lead_email: enrollments.leads.email ?? "",
          lead_full_name: enrollments.leads.full_name,
        });
      }
      if (page.length < MANUAL_REPLY_PAGE_SIZE) break;
    }
  }

  return messages;
}

/**
 * A human reply stops all outreach to that person, not only the sequence it
 * answers. Returns the enrollments ended. An enrollment started after the reply
 * arrived is left alone: it was a deliberate new start.
 */
export async function endActiveEnrollmentsOnReply(
  emails: (string | null | undefined)[],
  repliedAt: string | null,
): Promise<string[]> {
  const ended: string[] = [];
  const unique = new Set(
    emails.flatMap((email) => (email ? [email.trim().toLowerCase()] : [])),
  );
  for (const email of unique) {
    const enrollment = await getActiveEnrollmentForLeadEmail(email);
    if (enrollment === null) continue;
    if (Date.parse(repliedAt ?? "") < Date.parse(enrollment.created_at ?? "")) {
      continue;
    }
    await cancelRemainingMessages(enrollment.id, "reply");
    await endEnrollmentIfActive(enrollment.id, "replied");
    ended.push(enrollment.id);
  }
  return ended;
}

/**
 * Keeps the time an unconfirmed Inbox reply was attempted in `sent_at`, so a
 * retry can look for it in Gmail. Only rows with a Gmail id or `sent` status
 * are read as sent mail.
 */
export async function stampManualReplyAttempt(id: string, at: Date): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("manual_replies")
    .update({ sent_at: at.toISOString() })
    .eq("id", id)
    .neq("status", "sent");

  if (error) throw repositoryError("stampManualReplyAttempt", error.message);
}

/**
 * Gmail message ids of replies Ben sent from the Levyr Inbox in the last
 * poll window, so a poll can never count one as an inbound reply.
 */
async function getManualReplyMessageIds(
  mailboxId: string,
): Promise<string[]> {
  const cutoff = new Date(
    Date.now() - POLL_WINDOW_DAYS * 86_400_000,
  ).toISOString();

  const ids: string[] = [];

  // Page past PostgREST's 1,000-row cap so a busy 30-day window is never
  // truncated (a missed id is a defense-in-depth layer, but an incomplete one).
  for (let from = 0; ; from += MANUAL_REPLY_PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("manual_replies")
      .select("gmail_message_id")
      .eq("mailbox_id", mailboxId)
      .not("gmail_message_id", "is", null)
      .gte("sent_at", cutoff)
      .order("sent_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + MANUAL_REPLY_PAGE_SIZE - 1);

    if (error) throw repositoryError("getManualReplyMessageIds", error.message);

    const page = data ?? [];
    for (const row of page) {
      const id =
        (row as { gmail_message_id: string | null }).gmail_message_id ?? "";
      if (id !== "") ids.push(id);
    }

    if (page.length < MANUAL_REPLY_PAGE_SIZE) break;
  }

  return ids;
}

/** Batches the `in` filter so a large 60-day window cannot overflow the URL. */
async function getEnrollmentStatuses(
  ids: string[],
): Promise<Map<string, EnrollmentStatus>> {
  const statuses = new Map<string, EnrollmentStatus>();

  for (let from = 0; from < ids.length; from += ENROLLMENT_CHUNK) {
    const chunk = ids.slice(from, from + ENROLLMENT_CHUNK);
    const { data, error } = await supabaseAdmin()
      .from("enrollments")
      .select("id,status")
      .in("id", chunk);

    if (error) throw repositoryError("getPollContext", error.message);

    for (const row of (data ?? []) as unknown as {
      id: string;
      status: EnrollmentStatus;
    }[]) {
      statuses.set(row.id, row.status);
    }
  }

  return statuses;
}

/**
 * Inserts one poll event, deduplicated by `events(source_message_id)`.
 *
 * The unique index is partial (`where source_message_id is not null`), which
 * PostgREST cannot name as an `on_conflict` target. Inserting and treating
 * Postgres 23505 as "already recorded" is the same semantics: a re-polled
 * message never writes a second event.
 *
 * Returns true only when a row was inserted.
 */
export async function insertEvent(input: InsertEventInput): Promise<boolean> {
  const row: Record<string, string> = {
    type: input.type,
    source_message_id: input.sourceMessageId,
  };
  if (input.messageId) row.message_id = input.messageId;
  if (input.enrollmentId) row.enrollment_id = input.enrollmentId;
  if (typeof input.snippet === "string" && input.snippet !== "") {
    row.snippet = input.snippet;
  }
  if (
    typeof input.occurredAt === "string" &&
    Number.isFinite(Date.parse(input.occurredAt))
  ) {
    row.occurred_at = input.occurredAt;
  }

  const { data, error } = await supabaseAdmin()
    .from("events")
    .insert(row)
    .select("id")
    .maybeSingle();

  if (error) {
    if (isUniqueViolation(error)) return false;
    throw repositoryError("insertEvent", error.message);
  }

  return data !== null;
}

/**
 * Applies a decided action idempotently: insert the event (skip a duplicate),
 * cancel scheduled steps, and end the enrollment while it is still active.
 * Every step is safe to repeat, so a retried poll cannot double-write.
 */
export async function applyPollAction(
  action: PollAction,
  matched: EnrollmentCandidate | null,
  classified: PollClassification,
): Promise<AppliedPollAction> {
  let eventInserted = false;

  if (action.event !== null) {
    eventInserted = await insertEvent({
      messageId: matched?.messageId ?? null,
      enrollmentId: matched?.enrollmentId ?? null,
      type: action.event,
      snippet: action.event === "reply" ? (classified.snippet ?? null) : null,
      sourceMessageId: classified.sourceMessageId,
      occurredAt: classified.occurredAt ?? null,
    });
  }

  let cancelled = 0;
  if (action.cancelRemaining && matched !== null) {
    cancelled = await cancelRemainingMessages(
      matched.enrollmentId,
      action.event ?? undefined,
    );
  }

  // Never relabels an enrollment stopped or finished since the poll began.
  if (action.enrollment !== null && matched !== null) {
    await endEnrollmentIfActive(matched.enrollmentId, action.enrollment);
  }

  return {
    eventInserted,
    enrollmentStatus: action.enrollment ?? matched?.enrollmentStatus ?? null,
    cancelled,
  };
}
