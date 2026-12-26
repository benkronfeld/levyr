import "server-only";

import { startOfZonedDay } from "@/lib/engine/time-window";
import type {
  EnrollmentFacts,
  InvariantData,
  MessageFacts,
  SentFacts,
  SequenceFacts,
} from "@/lib/health/invariants";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { selectInBatches } from "@/lib/supabase/batch";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { getSettings } from "@/lib/supabase/settings";

/** Read-only queries behind the health checks and the Health page. */

const PAGE_SIZE = 1_000;
/** How far back the duplicate-send check looks. */
const DUPLICATE_DAYS = 7;

interface Result {
  data: unknown;
  error: { message: string } | null;
}

function fail(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

async function readAll<T>(
  operation: string,
  query: (from: number, to: number) => PromiseLike<Result>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await query(from, from + PAGE_SIZE - 1);
    if (error) throw fail(operation, error.message);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

/** A queued message with the names the Health page shows. */
export interface HealthMessage extends MessageFacts {
  contact: string;
  sequence: string;
  error: string | null;
}

export interface HealthData extends InvariantData {
  messages: HealthMessage[];
}

interface RawLead {
  full_name: string | null;
  email: string | null;
}

interface RawMessage {
  id: string;
  enrollment_id: string;
  mailbox_id: string | null;
  status: MessageFacts["status"];
  scheduled_at: string;
  next_attempt_at: string | null;
  claimed_at: string | null;
  sent_at: string | null;
  after_send_pending: boolean;
  to_email: string | null;
  error: string | null;
  enrollments: {
    sequence_id: string;
    leads: RawLead | null;
    sequences: { name: string } | null;
  };
}

const MESSAGE_COLUMNS =
  "id,enrollment_id,mailbox_id,status,scheduled_at,next_attempt_at," +
  "claimed_at,sent_at,after_send_pending,to_email,error," +
  "enrollments!inner(sequence_id,leads(full_name,email),sequences(name))";

function contactName(lead: RawLead | null, toEmail: string | null): string {
  return lead?.full_name || toEmail || "Deleted contact";
}

function toMessage(row: RawMessage): HealthMessage {
  return {
    id: row.id,
    enrollmentId: row.enrollment_id,
    sequenceId: row.enrollments.sequence_id,
    mailboxId: row.mailbox_id,
    status: row.status,
    scheduledAt: row.scheduled_at,
    nextAttemptAt: row.next_attempt_at,
    claimedAt: row.claimed_at,
    sentAt: row.sent_at,
    afterSendPending: row.after_send_pending,
    toEmail: row.to_email,
    contact: contactName(row.enrollments.leads, row.to_email),
    sequence: row.enrollments.sequences?.name ?? "",
    error: row.error,
  };
}

async function loadQueuedMessages(): Promise<HealthMessage[]> {
  const [unsent, pending] = await Promise.all([
    readAll<RawMessage>("health unsent", (from, to) =>
      supabaseAdmin()
        .from("messages")
        .select(MESSAGE_COLUMNS)
        .in("status", ["scheduled", "sending"])
        .order("id")
        .range(from, to),
    ),
    readAll<RawMessage>("health after-send", (from, to) =>
      supabaseAdmin()
        .from("messages")
        .select(MESSAGE_COLUMNS)
        .eq("status", "sent")
        .eq("after_send_pending", true)
        .order("id")
        .range(from, to),
    ),
  ]);
  return [...unsent, ...pending].map(toMessage);
}

async function loadActiveEnrollments(): Promise<EnrollmentFacts[]> {
  const rows = await readAll<{
    id: string;
    sequence_id: string;
    created_at: string;
    leads: { email: string | null } | null;
  }>("health enrollments", (from, to) =>
    supabaseAdmin()
      .from("enrollments")
      .select("id,sequence_id,created_at,leads(email)")
      .eq("status", "active")
      .order("id")
      .range(from, to),
  );
  return rows.map((row) => ({
    id: row.id,
    sequenceId: row.sequence_id,
    createdAt: row.created_at,
    leadEmail: row.leads?.email ?? null,
  }));
}

async function loadSequences(): Promise<SequenceFacts[]> {
  const rows = await readAll<{
    id: string;
    status: string;
    paused_at: string | null;
    mailbox_id: string | null;
    timezone: string;
    window_days: number[];
    window_start: string;
    window_end: string;
    sequence_steps: { id: string; position: number }[];
  }>("health sequences", (from, to) =>
    supabaseAdmin()
      .from("sequences")
      .select(
        "id,status,paused_at,mailbox_id,timezone,window_days,window_start," +
          "window_end,sequence_steps(id,position)",
      )
      .order("id")
      .range(from, to),
  );
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    paused: row.paused_at !== null,
    mailboxId: row.mailbox_id,
    timeZone: row.timezone,
    windowDays: row.window_days,
    windowStart: row.window_start,
    windowEnd: row.window_end,
    steps: row.sequence_steps,
  }));
}

/** The same definition of "bounced" the enrollment audience blocks on. */
async function loadBouncedEmails(): Promise<Set<string>> {
  const [fromStatus, fromEvents, kept] = await Promise.all([
    readAll<{ to_email: string | null }>("health bounced", (from, to) =>
      supabaseAdmin()
        .from("messages")
        .select("id,to_email,enrollments!inner(status)")
        .eq("status", "sent")
        .eq("enrollments.status", "bounced")
        .order("id")
        .range(from, to),
    ),
    readAll<{ messages: { to_email: string | null } | null }>(
      "health bounce events",
      (from, to) =>
        supabaseAdmin()
          .from("events")
          .select("id,messages!inner(to_email)")
          .eq("type", "bounce")
          .order("id")
          .range(from, to),
    ),
    readAll<{ email: string }>("health bounced addresses", (from, to) =>
      supabaseAdmin()
        .from("bounced_addresses")
        .select("email")
        .order("email")
        .range(from, to),
    ),
  ]);
  const addresses = [
    ...kept.map((row) => row.email),
    ...fromStatus.map((row) => row.to_email),
    ...fromEvents.map((row) => row.messages?.to_email),
  ];
  return new Set(
    addresses
      .map((address) => (address ?? "").trim().toLowerCase())
      .filter((address) => address !== ""),
  );
}

async function loadRecentSent(now: Date): Promise<SentFacts[]> {
  const since = new Date(now.getTime() - DUPLICATE_DAYS * 86_400_000);
  const rows = await readAll<{
    id: string;
    enrollment_id: string;
    step_id: string;
    gmail_message_id: string | null;
    enrollments: { sequence_id: string };
  }>("health sent", (from, to) =>
    supabaseAdmin()
      .from("messages")
      .select(
        "id,enrollment_id,step_id,gmail_message_id," +
          "enrollments!inner(sequence_id)",
      )
      .eq("status", "sent")
      .gte("sent_at", since.toISOString())
      .order("id")
      .range(from, to),
  );
  return rows.map((row) => ({
    id: row.id,
    enrollmentId: row.enrollment_id,
    sequenceId: row.enrollments.sequence_id,
    stepId: row.step_id,
    gmailMessageId: row.gmail_message_id,
  }));
}

async function loadMailboxFacts(dayStart: Date) {
  const mailboxes = await listMailboxes();
  return Promise.all(
    mailboxes.map(async (mailbox) => {
      const [today, latest] = await Promise.all([
        supabaseAdmin()
          .from("messages")
          .select("id", { count: "exact", head: true })
          .eq("mailbox_id", mailbox.id)
          .eq("status", "sent")
          .gte("sent_at", dayStart.toISOString()),
        supabaseAdmin()
          .from("messages")
          .select("sent_at")
          .eq("mailbox_id", mailbox.id)
          .eq("status", "sent")
          .not("sent_at", "is", null)
          .order("sent_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (today.error) throw fail("health sent today", today.error.message);
      if (latest.error) throw fail("health last sent", latest.error.message);
      return {
        id: mailbox.id,
        status: mailbox.status,
        dailyCap: mailbox.daily_cap,
        sentToday: today.count ?? 0,
        lastSentAt:
          (latest.data as { sent_at: string } | null)?.sent_at ?? null,
      };
    }),
  );
}

/** Everything the invariant rules read. */
export async function loadHealthData(now: Date): Promise<HealthData> {
  const settings = await getSettings();
  // Enrollments are read before messages: a launch in between then shows as
  // nothing, not as an enrollment without a message.
  const enrollments = await loadActiveEnrollments();
  const [messages, sequences, mailboxes, recentSent] = await Promise.all([
    loadQueuedMessages(),
    loadSequences(),
    loadMailboxFacts(startOfZonedDay(now, settings.timezone)),
    loadRecentSent(now),
  ]);

  const queued = new Set(
    messages
      .filter((row) => row.status !== "sent" || row.afterSendPending)
      .map((row) => row.enrollmentId),
  );
  const activeIds = enrollments.map((row) => row.id);

  const [sentSteps, events, bouncedEmails] = await Promise.all([
    selectInBatches<{ enrollment_id: string; step_id: string }>(
      activeIds.filter((id) => !queued.has(id)),
      "health sent steps",
      (batch, from, to) =>
        supabaseAdmin()
          .from("messages")
          .select("id,enrollment_id,step_id")
          .in("enrollment_id", batch)
          .eq("status", "sent")
          .order("id")
          .range(from, to),
    ),
    selectInBatches<{ enrollment_id: string; type: string }>(
      activeIds,
      "health events",
      (batch, from, to) =>
        supabaseAdmin()
          .from("events")
          .select("id,enrollment_id,type")
          .in("enrollment_id", batch)
          .in("type", ["reply", "bounce"])
          .order("id")
          .range(from, to),
    ),
    messages.some((row) => row.status !== "sent")
      ? loadBouncedEmails()
      : Promise.resolve(new Set<string>()),
  ]);

  return {
    now,
    timeZone: settings.timezone,
    maxGapSeconds: settings.max_gap_seconds,
    enrollments,
    sequences,
    messages,
    sentSteps: sentSteps.map((row) => ({
      enrollmentId: row.enrollment_id,
      stepId: row.step_id,
    })),
    recentSent,
    events: events.map((row) => ({
      enrollmentId: row.enrollment_id,
      type: row.type,
    })),
    bouncedEmails,
    mailboxes,
  };
}

export interface EndedRecord {
  id: string;
  sequenceId: string;
  contact: string;
  sequence: string;
  since: string | null;
  error: string | null;
}

export async function loadFailedMessages(
  limit: number,
): Promise<{ total: number; records: EndedRecord[] }> {
  const { data, count, error } = await supabaseAdmin()
    .from("messages")
    .select(MESSAGE_COLUMNS, { count: "exact" })
    .eq("status", "failed")
    .order("scheduled_at", { ascending: false })
    .limit(limit);
  if (error) throw fail("health failed", error.message);

  return {
    total: count ?? 0,
    records: ((data ?? []) as unknown as RawMessage[]).map((row) => {
      const message = toMessage(row);
      return {
        id: message.id,
        sequenceId: message.sequenceId,
        contact: message.contact,
        sequence: message.sequence,
        since: message.claimedAt ?? message.scheduledAt,
        error: message.error,
      };
    }),
  };
}

export async function loadStoppedEnrollments(
  limit: number,
): Promise<{ total: number; records: EndedRecord[] }> {
  const { data, count, error } = await supabaseAdmin()
    .from("enrollments")
    .select("id,sequence_id,created_at,leads(full_name,email),sequences(name)", {
      count: "exact",
    })
    .eq("status", "stopped")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw fail("health stopped", error.message);

  const rows = (data ?? []) as unknown as {
    id: string;
    sequence_id: string;
    created_at: string | null;
    leads: RawLead | null;
    sequences: { name: string } | null;
  }[];
  return {
    total: count ?? 0,
    records: rows.map((row) => ({
      id: row.id,
      sequenceId: row.sequence_id,
      contact: contactName(row.leads, row.leads?.email ?? null),
      sequence: row.sequences?.name ?? "",
      since: row.created_at,
      error: null,
    })),
  };
}

/**
 * Sends that failed since `since`. A failed row keeps its claim time; an older
 * row without one falls back to when it was due.
 */
export async function countSendFailuresSince(since: Date): Promise<number> {
  const at = `"${since.toISOString()}"`;
  const { count, error } = await supabaseAdmin()
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("status", "failed")
    .or(`claimed_at.gte.${at},and(claimed_at.is.null,scheduled_at.gte.${at})`);
  if (error) throw fail("countSendFailuresSince", error.message);
  return count ?? 0;
}

/** Keys of already-resolved errors that start with `prefix`. */
export async function loadResolvedErrorKeys(
  prefix: string,
): Promise<Set<string>> {
  const rows = await readAll<{ dedupe_key: string }>(
    "loadResolvedErrorKeys",
    (from, to) =>
      supabaseAdmin()
        .from("app_errors")
        .select("dedupe_key")
        .like("dedupe_key", `${prefix}%`)
        .not("resolved_at", "is", null)
        .order("dedupe_key")
        .range(from, to),
  );
  return new Set(rows.map((row) => row.dedupe_key));
}
