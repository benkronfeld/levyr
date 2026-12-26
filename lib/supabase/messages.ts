import "server-only";

import type { ClaimedMessage } from "@/lib/engine/types";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type MessageStatus =
  | "scheduled"
  | "sending"
  | "sent"
  | "failed"
  | "cancelled";

/** Explicit message columns; never `select("*")`. */
const MESSAGE_COLUMNS =
  "id,enrollment_id,step_id,mailbox_id,scheduled_at,status,attempts," +
  "next_attempt_at,rfc822_message_id,gmail_message_id,thread_id," +
  "tracking_token,rendered_subject,rendered_body,rendered_body_text," +
  "to_email,claimed_at,reconcile_attempts,sent_at,error";

const CLAIMED_COLUMNS =
  "id,enrollment_id,step_id,mailbox_id,tracking_token,rfc822_message_id," +
  "attempts,claimed_at";

const PAGE_SIZE = 1_000;

/** After this many failed reconciliations the send is declared unconfirmed. */
export const MAX_RECONCILE_ATTEMPTS = 3;

export interface MessageRow {
  id: string;
  enrollment_id: string;
  step_id: string;
  mailbox_id: string | null;
  scheduled_at: string;
  status: MessageStatus;
  attempts: number;
  next_attempt_at: string | null;
  rfc822_message_id: string | null;
  gmail_message_id: string | null;
  thread_id: string | null;
  tracking_token: string;
  rendered_subject: string | null;
  rendered_body: string | null;
  rendered_body_text: string | null;
  to_email: string | null;
  claimed_at: string | null;
  reconcile_attempts: number;
  sent_at: string | null;
  error: string | null;
}

export interface SequenceStepRow {
  id: string;
  sequence_id: string;
  position: number;
  template_id: string | null;
  subject_override: string | null;
  body_override: string | null;
  days_after_previous: number;
}

/** A sent message plus the enrollment/lead context the poll matches against. */
export interface PollSentMessage {
  id: string;
  enrollment_id: string;
  sequence_id: string;
  lead_id: string;
  lead_email: string;
  lead_full_name: string;
  thread_id: string | null;
  gmail_message_id: string | null;
  rfc822_message_id: string | null;
  rendered_subject: string | null;
  to_email: string | null;
  sent_at: string;
}

export interface MarkMessageSentInput {
  gmailMessageId: string;
  threadId: string;
  /** ISO timestamp. */
  sentAt: string;
  renderedSubject: string;
  renderedBody: string;
  renderedBodyText: string;
}

export interface RescheduleMessageInput {
  /** ISO timestamp. */
  nextAttemptAt: string;
  error: string;
}

export interface CreateNextMessageInput {
  enrollmentId: string;
  stepId: string;
  mailboxId: string;
  toEmail: string;
  /** ISO timestamp, already moved into a valid send window. */
  scheduledAt: string;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

interface ClaimedMessageRecord {
  id: string;
  enrollment_id: string;
  step_id: string;
  mailbox_id: string | null;
  tracking_token: string;
  rfc822_message_id: string | null;
  attempts: number;
  claimed_at: string | null;
}

interface EnrollmentContext {
  id: string;
  sequence_id: string;
  lead_id: string;
}

interface SequenceContext {
  id: string;
  mailbox_id: string | null;
  timezone: string;
  window_days: number[];
  window_start: string;
  window_end: string;
}

interface StepContext {
  id: string;
  position: number;
  template_id: string | null;
  subject_override: string | null;
  body_override: string | null;
  days_after_previous: number;
}

interface LeadContext {
  id: string;
  full_name: string;
  email: string | null;
  company: string | null;
  job_title: string | null;
}

interface MailboxContext {
  id: string;
  address: string;
}

interface TemplateContext {
  subject: string;
  body: string;
}

interface RawPollRow {
  id: string;
  enrollment_id: string;
  thread_id: string | null;
  gmail_message_id: string | null;
  rfc822_message_id: string | null;
  rendered_subject: string | null;
  to_email: string | null;
  sent_at: string;
  enrollments:
    | {
        sequence_id: string;
        lead_id: string;
        leads: { full_name: string; email: string } | null;
      }
    | null;
}

/**
 * The full claimed-message shape for one message.
 *
 * Reconciliation uses this after finding a message in Gmail: it restores the
 * same context the claim RPC returned, so after-send can run unchanged.
 * Returns null when the row (or its required context) is missing.
 */
export async function getClaimedMessageById(
  messageId: string,
): Promise<ClaimedMessage | null> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select(CLAIMED_COLUMNS)
    .eq("id", messageId)
    .maybeSingle();

  if (error) {
    throw repositoryError("getClaimedMessageById", error.message);
  }
  if (data === null) return null;

  const message = data as unknown as ClaimedMessageRecord;

  const { data: enrollmentData, error: enrollmentError } = await supabaseAdmin()
    .from("enrollments")
    .select("id,sequence_id,lead_id")
    .eq("id", message.enrollment_id)
    .maybeSingle();

  if (enrollmentError) {
    throw repositoryError(
      "getClaimedMessageById",
      enrollmentError.message,
    );
  }
  if (enrollmentData === null) return null;
  const enrollment = enrollmentData as unknown as EnrollmentContext;

  const [sequenceResult, stepResult, leadResult] = await Promise.all([
    supabaseAdmin()
      .from("sequences")
      .select(
        "id,mailbox_id,timezone,window_days,window_start,window_end",
      )
      .eq("id", enrollment.sequence_id)
      .maybeSingle(),
    supabaseAdmin()
      .from("sequence_steps")
      .select(
        "id,position,template_id,subject_override,body_override,days_after_previous",
      )
      .eq("id", message.step_id)
      .maybeSingle(),
    supabaseAdmin()
      .from("leads")
      .select("id,full_name,email,company,job_title")
      .eq("id", enrollment.lead_id)
      .maybeSingle(),
  ]);

  if (sequenceResult.error) {
    throw repositoryError("getClaimedMessageById", sequenceResult.error.message);
  }
  if (stepResult.error) {
    throw repositoryError("getClaimedMessageById", stepResult.error.message);
  }
  if (leadResult.error) {
    throw repositoryError("getClaimedMessageById", leadResult.error.message);
  }
  if (!sequenceResult.data || !stepResult.data || !leadResult.data) return null;

  const sequence = sequenceResult.data as unknown as SequenceContext;
  const step = stepResult.data as unknown as StepContext;
  const lead = leadResult.data as unknown as LeadContext;

  const mailboxId = message.mailbox_id ?? sequence.mailbox_id;
  if (mailboxId === null) return null;

  const { data: mailboxData, error: mailboxError } = await supabaseAdmin()
    .from("mailboxes")
    .select("id,address")
    .eq("id", mailboxId)
    .maybeSingle();

  if (mailboxError) {
    throw repositoryError("getClaimedMessageById", mailboxError.message);
  }
  if (mailboxData === null) return null;
  const mailbox = mailboxData as unknown as MailboxContext;

  let templateSubject: string | null = null;
  let templateBody: string | null = null;
  if (step.template_id !== null) {
    const { data: templateData, error: templateError } = await supabaseAdmin()
      .from("templates")
      .select("subject,body")
      .eq("id", step.template_id)
      .maybeSingle();

    if (templateError) {
      throw repositoryError(
        "getClaimedMessageById",
        templateError.message,
      );
    }
    if (templateData !== null) {
      const template = templateData as unknown as TemplateContext;
      templateSubject = template.subject;
      templateBody = template.body;
    }
  }

  return {
    messageId: message.id,
    enrollmentId: enrollment.id,
    sequenceId: enrollment.sequence_id,
    stepId: step.id,
    stepPosition: step.position,
    daysAfterPrevious: step.days_after_previous,
    mailboxId: mailbox.id,
    mailboxAddress: mailbox.address,
    // The address is optional on a lead; a missing one fails preflight's
    // recipient-shape check instead of crashing the engine.
    leadEmail: lead.email ?? "",
    leadFullName: lead.full_name,
    leadCompany: lead.company,
    leadJobTitle: lead.job_title,
    templateSubject,
    templateBody,
    subjectOverride: step.subject_override,
    bodyOverride: step.body_override,
    sequenceTimezone: sequence.timezone,
    windowDays: sequence.window_days,
    windowStart: sequence.window_start,
    windowEnd: sequence.window_end,
    trackingToken: message.tracking_token,
    rfc822MessageId: message.rfc822_message_id ?? "",
    attempts: message.attempts,
    claimedAt: message.claimed_at ?? new Date(0).toISOString(),
  };
}

/** One message row, or null when the id does not exist. */
export async function getMessageById(id: string): Promise<MessageRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw repositoryError("getMessageById", error.message);
  return (data as unknown as MessageRow | null) ?? null;
}

/**
 * Persists a successful send and its rendered content. False when the row was
 * no longer `sending`, so nothing was written.
 */
export async function markMessageSent(
  id: string,
  input: MarkMessageSentInput,
): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .update({
      status: "sent",
      gmail_message_id: input.gmailMessageId,
      thread_id: input.threadId,
      sent_at: input.sentAt,
      rendered_subject: input.renderedSubject,
      rendered_body: input.renderedBody,
      rendered_body_text: input.renderedBodyText,
      next_attempt_at: null,
      error: null,
      // Cleared once the next step is scheduled or the enrollment completes.
      // A crash between here and after-send is resumed by the tick.
      after_send_pending: true,
    })
    .eq("id", id)
    // Compare-and-set: never overwrite a row another reconcile already
    // resolved (sent or failed).
    .eq("status", "sending")
    .select("id");

  if (error) throw repositoryError("markMessageSent", error.message);
  return (data?.length ?? 0) > 0;
}

/**
 * What a claimed send is about to say, stored before Gmail is called: an
 * interrupted send is then found by its subject. Only a `sending` row.
 */
export async function setMessageContent(
  id: string,
  input: Pick<MarkMessageSentInput, "renderedSubject" | "renderedBody" | "renderedBodyText">,
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("messages")
    .update({
      rendered_subject: input.renderedSubject,
      rendered_body: input.renderedBody,
      rendered_body_text: input.renderedBodyText,
    })
    .eq("id", id)
    .eq("status", "sending");

  if (error) throw repositoryError("setMessageContent", error.message);
}

/** Replaces our `Message-ID` with the one Gmail actually put on the email. */
export async function setMessageRfc822Id(id: string, rfc822MessageId: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("messages")
    .update({ rfc822_message_id: rfc822MessageId })
    .eq("id", id)
    .eq("status", "sent");

  if (error) throw repositoryError("setMessageRfc822Id", error.message);
}

/**
 * Persists the address actually used for a claimed send. Bounce blocking
 * reads this snapshot while the send reads the live lead email; updating
 * it at claim time keeps the two in agreement when an address changed.
 */
export async function setMessageRecipient(
  id: string,
  email: string,
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("messages")
    .update({ to_email: email })
    .eq("id", id)
    .eq("status", "sending");

  if (error) throw repositoryError("setMessageRecipient", error.message);
}

/** Marks a sent message's after-send work as complete (idempotent). */
export async function clearAfterSendPending(id: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("messages")
    .update({ after_send_pending: false })
    .eq("id", id);

  if (error) throw repositoryError("clearAfterSendPending", error.message);
}

/** Sent messages whose after-send work (schedule/complete) still needs to run. */
export async function getAfterSendPendingMessages(
  limit = 5,
): Promise<MessageRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("status", "sent")
    .eq("after_send_pending", true)
    // Least-recently resumed first, so a persistently failing row cannot
    // starve later ones.
    .order("last_reconcile_at", { ascending: true, nullsFirst: true })
    .order("sent_at", { ascending: true })
    .limit(limit);

  if (error) throw repositoryError("getAfterSendPendingMessages", error.message);
  return (data ?? []) as unknown as MessageRow[];
}

/** Puts a retryable failure back in the queue with its next attempt time. */
export async function rescheduleMessage(
  id: string,
  input: RescheduleMessageInput,
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("messages")
    .update({
      status: "scheduled",
      next_attempt_at: input.nextAttemptAt,
      claimed_at: null,
      error: input.error,
    })
    .eq("id", id)
    .eq("status", "sending");

  if (error) throw repositoryError("rescheduleMessage", error.message);
}

/**
 * Releases a claim without consuming an attempt. `nextAttemptAt` delays the
 * next claim, so a row that keeps failing does not hold up its mailbox.
 */
export async function requeueClaimedMessage(
  id: string,
  nextAttemptAt: string | null = null,
): Promise<void> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select("attempts")
    .eq("id", id)
    .maybeSingle();

  if (error) throw repositoryError("requeueClaimedMessage", error.message);

  const previous = (data as unknown as { attempts: number } | null)?.attempts ?? 0;
  const attempts = Math.max(0, previous - 1);

  const { error: updateError } = await supabaseAdmin()
    .from("messages")
    .update({
      status: "scheduled",
      attempts,
      claimed_at: null,
      next_attempt_at: nextAttemptAt,
      error: null,
    })
    .eq("id", id)
    // Compare-and-set: a preflight may already have cancelled this row (reply,
    // bounce). Never resurrect it as `scheduled`.
    .eq("status", "sending");


  if (updateError) {
    throw repositoryError("requeueClaimedMessage", updateError.message);
  }
}

/**
 * Marks a message terminally failed. `claimed_at` stays: it records when the
 * send was attempted, which recovery needs before it may queue the row again.
 */
export async function failMessage(id: string, error: string): Promise<void> {
  const { error: updateError } = await supabaseAdmin()
    .from("messages")
    .update({
      status: "failed",
      error,
      next_attempt_at: null,
    })
    .eq("id", id)
    // Compare-and-set: never overwrite a row another reconcile resolved.
    .eq("status", "sending");

  if (updateError) throw repositoryError("failMessage", updateError.message);
}

/**
 * Cancels every still-scheduled message for an enrollment and returns how many
 * were cancelled. Used when an enrollment replies, bounces, stops, or a send
 * fails terminally.
 */
export async function cancelRemainingMessages(
  enrollmentId: string,
  reason?: string,
): Promise<number> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .update({ status: "cancelled", error: reason ?? null })
    .eq("enrollment_id", enrollmentId)
    .eq("status", "scheduled")
    .select("id");

  if (error) throw repositoryError("cancelRemainingMessages", error.message);
  return data?.length ?? 0;
}

/**
 * Rows stuck in `sending` past the cutoff. Includes rows at or over the
 * attempt cap so a partial failure (the counter committed but the fail write
 * did not) is seen again and failed on the next visit. Never used to resend;
 * only to look the RFC 822 Message-ID up in Gmail.
 */
export async function getStuckSendingMessages(
  olderThanMinutes: number,
  limit: number,
): Promise<MessageRow[]> {
  const cutoff = new Date(Date.now() - olderThanMinutes * 60_000).toISOString();

  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("status", "sending")
    .lt("claimed_at", cutoff)
    // Least-recently examined first, so a row that keeps returning pending
    // cannot monopolize the five recovery slots.
    .order("last_reconcile_at", { ascending: true, nullsFirst: true })
    .order("claimed_at", { ascending: true })
    .limit(limit);

  if (error) throw repositoryError("getStuckSendingMessages", error.message);
  return (data ?? []) as unknown as MessageRow[];
}

/**
 * Atomically records one reconciliation visit and returns the new attempt
 * count, or null when the row is gone. `count` is false for a transient error
 * that should leave the cap untouched but still rotate the row. Callers fail
 * the message when the count reaches MAX_RECONCILE_ATTEMPTS.
 */
export async function recordReconcileAttempt(
  id: string,
  count: boolean,
): Promise<number | null> {
  const { data, error } = await supabaseAdmin().rpc(
    "record_reconcile_attempt",
    { p_message_id: id, p_count: count },
  );

  if (error) throw repositoryError("recordReconcileAttempt", error.message);
  return typeof data === "number" ? data : null;
}

/**
 * Sent messages for one mailbox in the last `sinceDays`, with enrollment,
 * sequence, and lead context. Paged past the 1,000-row response cap.
 */
export async function getSentMessagesForPoll(
  mailboxId: string,
  sinceDays: number,
): Promise<PollSentMessage[]> {
  const cutoff = new Date(Date.now() - sinceDays * 86_400_000).toISOString();
  const rows: RawPollRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("messages")
      .select(
        "id,enrollment_id,thread_id,gmail_message_id,rfc822_message_id," +
          "rendered_subject,to_email,sent_at," +
          "enrollments!inner(sequence_id,lead_id,leads!inner(full_name,email))",
      )
      .eq("mailbox_id", mailboxId)
      .eq("status", "sent")
      .gte("sent_at", cutoff)
      .order("sent_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      throw repositoryError("getSentMessagesForPoll", error.message);
    }

    const page = (data ?? []) as unknown as RawPollRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  const messages: PollSentMessage[] = [];
  for (const row of rows) {
    const enrollment = row.enrollments;
    if (enrollment === null || enrollment.leads === null) continue;

    messages.push({
      id: row.id,
      enrollment_id: row.enrollment_id,
      sequence_id: enrollment.sequence_id,
      lead_id: enrollment.lead_id,
      lead_email: enrollment.leads.email ?? "",
      lead_full_name: enrollment.leads.full_name,
      thread_id: row.thread_id,
      gmail_message_id: row.gmail_message_id,
      rfc822_message_id: row.rfc822_message_id,
      rendered_subject: row.rendered_subject,
      to_email: row.to_email,
      sent_at: row.sent_at,
    });
  }

  return messages;
}

/** The newest sent message whose rendered subject is non-blank, or null. */
export async function getLatestSentSubjectWithText(
  enrollmentId: string,
): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select("rendered_subject")
    .eq("enrollment_id", enrollmentId)
    .eq("status", "sent")
    .not("rendered_subject", "is", null)
    .neq("rendered_subject", "")
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw repositoryError("getLatestSentSubjectWithText", error.message);
  }

  const row = data as unknown as { rendered_subject: string | null } | null;
  const subject = row?.rendered_subject?.trim() ?? "";
  return subject === "" ? null : subject;
}

/** The newest sent message for an enrollment, or null. */
export async function getLatestSentMessage(
  enrollmentId: string,
): Promise<MessageRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("enrollment_id", enrollmentId)
    .eq("status", "sent")
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw repositoryError("getLatestSentMessage", error.message);
  return (data as unknown as MessageRow | null) ?? null;
}

/** The Gmail ids of every sent message of an enrollment (at most one per step). */
export async function getSentThreadRefs(
  enrollmentId: string,
): Promise<Pick<MessageRow, "thread_id" | "gmail_message_id">[]> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select("thread_id,gmail_message_id")
    .eq("enrollment_id", enrollmentId)
    .eq("status", "sent");

  if (error) throw repositoryError("getSentThreadRefs", error.message);
  return (data ?? []) as unknown as Pick<
    MessageRow,
    "thread_id" | "gmail_message_id"
  >[];
}

/**
 * Inserts the next scheduled step. The tracking token comes from the database
 * default, so no caller ever invents one.
 */
export async function createNextMessage(
  input: CreateNextMessageInput,
): Promise<MessageRow> {
  // Idempotent per (enrollment, step): a concurrent reconciliation cannot
  // create a second copy of the same follow-up.
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .upsert(
      {
        enrollment_id: input.enrollmentId,
        step_id: input.stepId,
        mailbox_id: input.mailboxId,
        to_email: input.toEmail,
        scheduled_at: input.scheduledAt,
        status: "scheduled",
      },
      { onConflict: "enrollment_id,step_id", ignoreDuplicates: true },
    )
    .select(MESSAGE_COLUMNS)
    .maybeSingle();

  if (error) throw repositoryError("createNextMessage", error.message);
  if (data !== null) return data as unknown as MessageRow;

  const { data: existing, error: readError } = await supabaseAdmin()
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("enrollment_id", input.enrollmentId)
    .eq("step_id", input.stepId)
    .maybeSingle();

  if (readError) throw repositoryError("createNextMessage", readError.message);
  if (existing === null) {
    throw repositoryError("createNextMessage", "row missing after upsert");
  }
  return existing as unknown as MessageRow;
}

/** The next step after `afterPosition` in a sequence, or null at the end. */
export async function getNextStep(
  sequenceId: string,
  afterPosition: number,
): Promise<SequenceStepRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("sequence_steps")
    .select(
      "id,sequence_id,position,template_id,subject_override,body_override,days_after_previous",
    )
    .eq("sequence_id", sequenceId)
    .gt("position", afterPosition)
    .order("position", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw repositoryError("getNextStep", error.message);
  return (data as unknown as SequenceStepRow | null) ?? null;
}
