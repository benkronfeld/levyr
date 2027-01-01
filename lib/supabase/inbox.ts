import "server-only";

import {
  latestReplyPerThread,
  orderByLatestActivity,
} from "@/lib/inbox/threads";
import type { InboxReplyRow } from "@/lib/inbox/types";
import { isReplyUnread, isThreadHidden } from "@/lib/inbox/unread";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** PostgREST caps a response at 1,000 rows; page past it explicitly. */
const PAGE_SIZE = 1_000;
/** Match the reply schema's 50k cap; the plain text is derived from it. */
const BODY_MAX = 50_000;
const ERROR_TEXT_MAX = 500;

/** The stored context one opened thread reply is built from. */
export interface ThreadContext {
  threadId: string;
  mailboxId: string | null;
  enrollmentId: string | null;
  sequenceId: string | null;
  sequenceName: string | null;
  /** `messages.to_email`, the fallback recipient. */
  fallbackTo: string | null;
  /** `messages.rendered_subject`, the fallback reply subject. */
  fallbackSubject: string | null;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** PostgREST returns an object for a to-one embed; tolerate an array anyway. */
function oneEmbedded(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return asRecord(value[0] ?? null);
  return asRecord(value);
}

/** The owner's last-open and delete times, keyed by Gmail thread id. */
async function listInboxReads(): Promise<{
  reads: Map<string, string>;
  hidden: Map<string, string>;
}> {
  const reads = new Map<string, string>();
  const hidden = new Map<string, string>();

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("inbox_reads")
      .select("thread_id,read_at,hidden_at")
      .order("thread_id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw repositoryError("listInboxReads", error.message);

    const page = (data ?? []) as unknown[];
    for (const raw of page) {
      const row = asRecord(raw);
      if (row === null) continue;
      const threadId = asString(row.thread_id);
      const readAt = asString(row.read_at);
      if (threadId !== null && readAt !== null) reads.set(threadId, readAt);
      const hiddenAt = asString(row.hidden_at);
      if (threadId !== null && hiddenAt !== null) hidden.set(threadId, hiddenAt);
    }

    if (page.length < PAGE_SIZE) break;
  }

  return { reads, hidden };
}

/** The newest reply the owner sent from the Inbox, per Gmail thread id. */
async function listLatestSentReplies(): Promise<Map<string, string>> {
  const latest = new Map<string, string>();

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("manual_replies")
      .select("thread_id,sent_at")
      .eq("status", "sent")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw repositoryError("listLatestSentReplies", error.message);

    const page = (data ?? []) as unknown[];
    for (const raw of page) {
      const row = asRecord(raw);
      const threadId = row === null ? null : asString(row.thread_id);
      const sentAt = row === null ? null : asString(row.sent_at);
      if (threadId === null || sentAt === null) continue;
      const previous = latest.get(threadId);
      if (previous === undefined || Date.parse(sentAt) > Date.parse(previous)) {
        latest.set(threadId, sentAt);
      }
    }

    if (page.length < PAGE_SIZE) break;
  }

  return latest;
}

/**
 * Inbound replies, ordered by each thread's newest message, with the sequence and lead context the Inbox
 * list renders. One row is returned per Gmail thread: every reply in the same
 * conversation (including one from a CC'd third party such as an assistant)
 * collapses onto its latest reply, so the Inbox shows one entry per thread.
 * Rows that cannot open a conversation (no thread id) or name a sender are
 * skipped rather than surfaced as broken rows.
 */
export async function listInboxReplies(
  sequenceId: string | null,
): Promise<InboxReplyRow[]> {
  const replies: InboxReplyRow[] = [];
  const { reads, hidden } = await listInboxReads();
  const select =
    "id,occurred_at,message_id," +
    "messages!inner(id,thread_id,mailbox_id,to_email,rendered_subject)," +
    "enrollments!inner(id,sequence_id,sequences!inner(id,name),leads(full_name,email))";

  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabaseAdmin()
      .from("events")
      .select(select)
      .eq("type", "reply");

    if (sequenceId !== null) {
      query = query.eq("enrollments.sequence_id", sequenceId);
    }

    const { data, error } = await query
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw repositoryError("listInboxReplies", error.message);

    const page = (data ?? []) as unknown[];
    for (const raw of page) {
      const row = asRecord(raw);
      if (row === null) continue;

      const message = oneEmbedded(row.messages);
      const enrollment = oneEmbedded(row.enrollments);
      if (message === null || enrollment === null) continue;

      const threadId = asString(message.thread_id);
      if (threadId === null || threadId === "") continue;

      const enrollmentId = asString(enrollment.id);
      const enrollmentSequenceId = asString(enrollment.sequence_id);
      const sequence = oneEmbedded(enrollment.sequences);
      if (
        enrollmentId === null ||
        enrollmentSequenceId === null ||
        sequence === null
      ) {
        continue;
      }

      const lead = oneEmbedded(enrollment.leads);
      const senderEmail =
        (lead === null ? null : asString(lead.email)) ??
        asString(message.to_email) ??
        "";
      if (senderEmail === "") continue;

      const occurredAt = asString(row.occurred_at) ?? "";
      replies.push({
        id: asString(row.id) ?? "",
        occurredAt,
        threadId,
        messageId: asString(row.message_id) ?? "",
        enrollmentId,
        sequenceId: enrollmentSequenceId,
        sequenceName: asString(sequence.name) ?? "",
        senderName: lead === null ? null : asString(lead.full_name),
        senderEmail,
        unread: isReplyUnread(occurredAt, reads.get(threadId) ?? null),
      });
    }

    if (page.length < PAGE_SIZE) break;
  }

  const shown = latestReplyPerThread(replies).filter(
    (reply) => !isThreadHidden(reply.occurredAt, hidden.get(reply.threadId)),
  );
  return orderByLatestActivity(shown, await listLatestSentReplies());
}

/**
 * Records that the owner has now seen everything in a thread. Later replies
 * in the same thread become unread again. Called when the Inbox opens a
 * conversation; idempotent.
 */
export async function markInboxThreadRead(threadId: string): Promise<string> {
  // Return the exact timestamp written: the unread rule compares event times
  // against `read_at`, so the client must use this server value as its cutoff.
  const readAt = new Date().toISOString();
  const { error } = await supabaseAdmin()
    .from("inbox_reads")
    .upsert({ thread_id: threadId, read_at: readAt }, { onConflict: "thread_id" });

  if (error) throw repositoryError("markInboxThreadRead", error.message);
  return readAt;
}

/** Makes a conversation unread again by dating its last open before any reply. */
export async function markInboxThreadUnread(threadId: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("inbox_reads")
    .upsert(
      { thread_id: threadId, read_at: new Date(0).toISOString() },
      { onConflict: "thread_id" },
    );

  if (error) throw repositoryError("markInboxThreadUnread", error.message);
}

/**
 * Deletes a conversation from the Inbox only; Gmail and events are untouched.
 * `through` is the newest reply the owner was shown: a later one, even one that
 * had already reached Gmail but not yet synced, brings the thread back.
 */
export async function hideInboxThread(
  threadId: string,
  through: string,
): Promise<void> {
  // Read only as far as what was shown, so a later reply returns as unread.
  const { error } = await supabaseAdmin()
    .from("inbox_reads")
    .upsert(
      { thread_id: threadId, read_at: through, hidden_at: through },
      { onConflict: "thread_id" },
    );

  if (error) throw repositoryError("hideInboxThread", error.message);
}

/** How many Inbox conversations have a reply the owner has not opened yet. */
export async function countUnreadInboxReplies(): Promise<number> {
  const replies = await listInboxReplies(null);
  return replies.reduce((count, reply) => count + (reply.unread ? 1 : 0), 0);
}

/**
 * The stored message context for a Gmail thread: which mailbox owns it, which
 * enrollment it belongs to, and the recipient/subject fallbacks. Null when no
 * sent message recorded that thread.
 */
export async function getThreadContext(
  threadId: string,
): Promise<ThreadContext | null> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select(
      "id,thread_id,mailbox_id,to_email,rendered_subject,enrollment_id," +
        "enrollments(sequence_id,sequences(id,name,mailbox_id))",
    )
    .eq("thread_id", threadId)
    .order("sent_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (error) throw repositoryError("getThreadContext", error.message);

  const row = asRecord(data);
  if (row === null) return null;

  const enrollment = oneEmbedded(row.enrollments);
  const sequence = enrollment === null ? null : oneEmbedded(enrollment.sequences);

  const rowMailboxId = asString(row.mailbox_id);
  const sequenceMailboxId = sequence === null ? null : asString(sequence.mailbox_id);

  return {
    threadId: asString(row.thread_id) ?? threadId,
    mailboxId: rowMailboxId ?? sequenceMailboxId ?? null,
    enrollmentId: asString(row.enrollment_id),
    sequenceId: enrollment === null ? null : asString(enrollment.sequence_id),
    sequenceName: sequence === null ? null : asString(sequence.name),
    fallbackTo: asString(row.to_email),
    fallbackSubject: asString(row.rendered_subject),
  };
}

/** One already-recorded Inbox reply, looked up by its idempotency token. */
export interface ExistingManualReply {
  id: string;
  mailboxId: string | null;
  gmailMessageId: string | null;
  threadId: string;
  rfc822MessageId: string | null;
  status: string;
  sentAt: string | null;
  error: string | null;
}

/**
 * Looks up an Inbox reply by the browser's idempotency token. A repeated POST
 * with the same token returns this row's outcome instead of sending again.
 */
export async function findManualReplyByToken(
  clientToken: string,
): Promise<ExistingManualReply | null> {
  const { data, error } = await supabaseAdmin()
    .from("manual_replies")
    .select(
      "id, mailbox_id, gmail_message_id, thread_id, rfc822_message_id, status, sent_at, error",
    )
    .eq("client_token", clientToken)
    .maybeSingle();

  if (error) throw repositoryError("findManualReplyByToken", error.message);

  const row = asRecord(data);
  if (row === null) return null;

  return {
    id: asString(row.id) ?? "",
    mailboxId: asString(row.mailbox_id),
    gmailMessageId: asString(row.gmail_message_id),
    threadId: asString(row.thread_id) ?? "",
    rfc822MessageId: asString(row.rfc822_message_id),
    status: asString(row.status) ?? "sent",
    sentAt: asString(row.sent_at),
    error: asString(row.error),
  };
}

/**
 * Reserves the idempotency token before the Gmail send. The unique
 * `client_token` index makes a concurrent second submission fail here, so two
 * requests can never both reach `sendMessage`.
 */
export async function reserveManualReply(input: {
  mailboxId: string;
  enrollmentId: string | null;
  threadId: string;
  clientToken: string;
  rfc822MessageId: string;
  body: string;
}): Promise<string> {
  const { data, error } = await supabaseAdmin()
    .from("manual_replies")
    .insert({
      mailbox_id: input.mailboxId,
      enrollment_id: input.enrollmentId,
      thread_id: input.threadId,
      gmail_message_id: null,
      client_token: input.clientToken,
      rfc822_message_id: input.rfc822MessageId,
      sent_at: null,
      body: input.body.slice(0, BODY_MAX),
      status: "pending",
      error: null,
    })
    .select("id")
    .single();

  if (error) throw repositoryError("reserveManualReply", error.message);

  const row = asRecord(data);
  const id = row === null ? null : asString(row.id);
  if (id === null) throw repositoryError("reserveManualReply", "missing id");
  return id;
}

/** Completes a reserved reply with its Gmail outcome. */
export async function updateManualReply(
  id: string,
  patch: {
    gmailMessageId: string | null;
    threadId?: string;
    /** The `Message-ID` Gmail put on the sent email, replacing ours. */
    rfc822MessageId?: string;
    status: "sent" | "failed" | "unknown";
    error: string | null;
  },
): Promise<void> {
  const values: Record<string, unknown> = {
    gmail_message_id: patch.gmailMessageId,
    status: patch.status,
    error: patch.error === null ? null : patch.error.slice(0, ERROR_TEXT_MAX),
    // A pending/failed/unknown row has no send time; only a sent row does.
    sent_at: patch.status === "sent" ? new Date().toISOString() : null,
  };
  if (patch.threadId !== undefined) values.thread_id = patch.threadId;
  if (patch.rfc822MessageId !== undefined) values.rfc822_message_id = patch.rfc822MessageId;

  const { error } = await supabaseAdmin()
    .from("manual_replies")
    .update(values)
    .eq("id", id);

  if (error) throw repositoryError("updateManualReply", error.message);
}

/** Releases a reservation that definitely never reached Gmail. */
export async function deleteManualReply(id: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("manual_replies")
    .delete()
    .eq("id", id);

  if (error) throw repositoryError("deleteManualReply", error.message);
}
