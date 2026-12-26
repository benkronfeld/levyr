import "server-only";

import type { MessageRow } from "@/lib/supabase/messages";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isUniqueViolation } from "@/lib/supabase/pg-errors";
import type { EnrollmentStatus } from "@/lib/leads/status";

/**
 * The reads and writes only recovery needs. Every write is a compare-and-set,
 * and none of them sends anything.
 */

export type RecoveryMessage = Pick<
  MessageRow,
    | "id"
    | "step_id"
    | "mailbox_id"
    | "status"
    | "thread_id"
    | "gmail_message_id"
    | "to_email"
    | "sent_at"
    | "error"
>;

export interface RecoveryContext {
  enrollment: {
    id: string;
    sequence_id: string;
    lead_id: string | null;
    status: EnrollmentStatus;
    created_at: string | null;
  };
  lead: { email: string | null } | null;
  sequence: {
    status: string;
    paused_at: string | null;
    mailbox_id: string | null;
    timezone: string;
    window_days: number[];
    window_start: string;
    window_end: string;
  } | null;
  steps: { id: string; position: number; days_after_previous: number }[];
  messages: RecoveryMessage[];
}

export interface AddressHistory {
  replied: boolean;
  bounced: boolean;
  activeElsewhere: boolean;
  /** Gmail ids of every email Levyr already knows it sent to these addresses. */
  knownGmailIds: Set<string>;
}

function check(operation: string, error: { message: string } | null): void {
  if (error) throw new Error(`${operation} failed: ${error.message}`);
}

export async function getRecoveryContext(
  enrollmentId: string,
): Promise<RecoveryContext | null> {
  const db = supabaseAdmin();
  const found = await db
    .from("enrollments")
    .select("id,sequence_id,lead_id,status,created_at")
    .eq("id", enrollmentId)
    .maybeSingle();
  check("getRecoveryContext", found.error);
  if (found.data === null) return null;
  const enrollment = found.data as unknown as RecoveryContext["enrollment"];

  const [lead, sequence, steps, messages] = await Promise.all([
    enrollment.lead_id === null
      ? Promise.resolve({ data: null, error: null })
      : db.from("leads").select("email").eq("id", enrollment.lead_id).maybeSingle(),
    db
      .from("sequences")
      .select("status,paused_at,mailbox_id,timezone,window_days,window_start,window_end")
      .eq("id", enrollment.sequence_id)
      .maybeSingle(),
    db
      .from("sequence_steps")
      .select("id,position,days_after_previous")
      .eq("sequence_id", enrollment.sequence_id)
      .order("position", { ascending: true }),
    db
      .from("messages")
      .select("id,step_id,mailbox_id,status,thread_id,gmail_message_id,to_email,sent_at,error")
      .eq("enrollment_id", enrollmentId),
  ]);
  for (const result of [lead, sequence, steps, messages]) {
    check("getRecoveryContext", result.error);
  }

  return {
    enrollment,
    lead: lead.data as unknown as RecoveryContext["lead"],
    sequence: sequence.data as unknown as RecoveryContext["sequence"],
    steps: (steps.data ?? []) as unknown as RecoveryContext["steps"],
    messages: (messages.data ?? []) as unknown as RecoveryMessage[],
  };
}

/** A literal, case-insensitive `ilike` pattern for one address. */
function literal(email: string): string {
  return email.replace(/[\\%_]/g, "\\$&");
}

/**
 * Everything ever recorded about these addresses, across every sequence and
 * every lead row that has held them.
 */
export async function getAddressHistory(
  addresses: readonly string[],
  enrollmentId: string,
  leadId: string | null,
): Promise<AddressHistory> {
  const db = supabaseAdmin();
  const history: AddressHistory = {
    replied: false,
    bounced: false,
    activeElsewhere: false,
    knownGmailIds: new Set(),
  };
  const note = (status: string, id: string) => {
    if (status === "replied") history.replied = true;
    if (status === "bounced") history.bounced = true;
    if (status === "active" && id !== enrollmentId) history.activeElsewhere = true;
  };
  const enrollmentIds = new Set([enrollmentId]);
  const leadIds = new Set(leadId === null ? [] : [leadId]);

  for (const address of addresses) {
    const kept = await db
      .from("bounced_addresses")
      .select("email")
      .eq("email", address.trim().toLowerCase());
    check("getAddressHistory", kept.error);
    if ((kept.data ?? []).length > 0) history.bounced = true;

    const leads = await db.from("leads").select("id").eq("email", address);
    check("getAddressHistory", leads.error);
    for (const row of (leads.data ?? []) as { id: string }[]) leadIds.add(row.id);

    const sent = await db
      .from("messages")
      .select("enrollment_id,gmail_message_id,enrollments!inner(status)")
      .ilike("to_email", literal(address));
    check("getAddressHistory", sent.error);
    for (const row of (sent.data ?? []) as unknown as {
      enrollment_id: string;
      gmail_message_id: string | null;
      enrollments: { status: string };
    }[]) {
      enrollmentIds.add(row.enrollment_id);
      note(row.enrollments.status, row.enrollment_id);
      if (row.gmail_message_id !== null) history.knownGmailIds.add(row.gmail_message_id);
    }

    const events = await db
      .from("events")
      .select("type,messages!inner(to_email)")
      .in("type", ["reply", "bounce"])
      .ilike("messages.to_email", literal(address));
    check("getAddressHistory", events.error);
    for (const row of (events.data ?? []) as unknown as { type: string }[]) {
      note(row.type === "reply" ? "replied" : "bounced", enrollmentId);
    }
  }

  if (leadIds.size > 0) {
    const rows = await db
      .from("enrollments")
      .select("id,status")
      .in("lead_id", [...leadIds]);
    check("getAddressHistory", rows.error);
    for (const row of (rows.data ?? []) as { id: string; status: string }[]) {
      enrollmentIds.add(row.id);
      note(row.status, row.id);
    }
  }

  const events = await db
    .from("events")
    .select("type")
    .in("type", ["reply", "bounce"])
    .in("enrollment_id", [...enrollmentIds]);
  check("getAddressHistory", events.error);
  for (const row of (events.data ?? []) as { type: string }[]) {
    note(row.type === "reply" ? "replied" : "bounced", enrollmentId);
  }

  return history;
}

/** Gmail ids of Inbox replies sent from these mailboxes since `since`. */
export async function getManualReplyIds(
  mailboxIds: readonly string[],
  since: Date,
): Promise<string[]> {
  const { data, error } = await supabaseAdmin()
    .from("manual_replies")
    .select("gmail_message_id")
    .in("mailbox_id", [...mailboxIds])
    .not("gmail_message_id", "is", null)
    .gte("sent_at", since.toISOString())
    .order("sent_at", { ascending: false })
    .limit(1_000);
  check("getManualReplyIds", error);
  return ((data ?? []) as { gmail_message_id: string }[]).map((row) => row.gmail_message_id);
}

/** Puts a `failed` or `cancelled` row back in the queue. Never a new row. */
export async function requeueRow(
  id: string,
  from: "failed" | "cancelled",
  input: { scheduledAt: string; toEmail: string },
): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .update({
      status: "scheduled",
      scheduled_at: input.scheduledAt,
      to_email: input.toEmail,
      attempts: 0,
      reconcile_attempts: 0,
      claimed_at: null,
      next_attempt_at: null,
      error: null,
    })
    .eq("id", id)
    .eq("status", from)
    .select("id");
  check("requeueRow", error);
  return (data?.length ?? 0) > 0;
}

/** Undoes `requeueRow` when the enrollment could not be reactivated. */
export async function unqueueRow(
  id: string,
  to: "failed" | "cancelled",
  reason: string | null,
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("messages")
    .update({ status: to, error: reason })
    .eq("id", id)
    .eq("status", "scheduled");
  check("unqueueRow", error);
}

/** Records that a `failed` row's email is in Gmail after all. */
export async function recordFoundSend(
  id: string,
  input: {
    gmailMessageId: string;
    threadId: string;
    sentAt: string;
    rfc822MessageId: string | null;
    afterSendPending: boolean;
  },
): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .update({
      status: "sent",
      gmail_message_id: input.gmailMessageId,
      thread_id: input.threadId,
      sent_at: input.sentAt,
      next_attempt_at: null,
      error: null,
      after_send_pending: input.afterSendPending,
      ...(input.rfc822MessageId === null
        ? {}
        : { rfc822_message_id: input.rfc822MessageId }),
    })
    .eq("id", id)
    .eq("status", "failed")
    .select("id");
  check("recordFoundSend", error);
  return (data?.length ?? 0) > 0;
}

/** Reopens a sequence that completed when its last enrollment stopped. */
export async function reopenSequence(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("sequences")
    .update({ status: "active" })
    .eq("id", id)
    .eq("status", "completed")
    .select("id");
  check("reopenSequence", error);
  return (data?.length ?? 0) > 0;
}

/** `conflict` when the lead is already active in another sequence. */
export async function activateEnrollment(
  id: string,
): Promise<"activated" | "conflict" | "changed"> {
  const { data, error } = await supabaseAdmin()
    .from("enrollments")
    .update({ status: "active" })
    .eq("id", id)
    .eq("status", "stopped")
    .select("id");
  if (error && isUniqueViolation(error)) return "conflict";
  check("activateEnrollment", error);
  return (data?.length ?? 0) > 0 ? "activated" : "changed";
}
