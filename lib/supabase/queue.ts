import "server-only";

import { startOfZonedDay } from "@/lib/engine/time-window";
import { describeQueueState } from "@/lib/sequences/queue";
import type {
  QueueData,
  QueueRow,
  QueueStatus,
} from "@/lib/sequences/queue-types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { DataError } from "@/lib/supabase/pg-errors";
import { getSettings } from "@/lib/supabase/settings";

/** Supabase caps every response at Max Rows (1,000 by default) with no error. */
const PAGE_SIZE = 1_000;

/**
 * `leads` is a LEFT embed so a message whose contact was deleted still lists.
 * The other embeds follow non-null foreign keys.
 */
const QUEUE_COLUMNS =
  "id,status,scheduled_at,next_attempt_at,claimed_at,error,to_email," +
  "mailbox_id,enrollment_id,sequence_steps(position)," +
  "enrollments(status,sequence_id,leads(full_name,email)," +
  "sequences(name,status,paused_at,mailbox_id,timezone,window_days," +
  "window_start,window_end))";

interface RawLead {
  full_name: string | null;
  email: string | null;
}

interface RawSequence {
  name: string;
  status: string;
  paused_at: string | null;
  mailbox_id: string | null;
  timezone: string;
  window_days: number[];
  window_start: string;
  window_end: string;
}

interface RawQueueRow {
  id: string;
  status: QueueStatus;
  scheduled_at: string;
  next_attempt_at: string | null;
  claimed_at: string | null;
  error: string | null;
  to_email: string | null;
  mailbox_id: string | null;
  enrollment_id: string;
  sequence_steps: { position: number };
  enrollments: {
    status: string;
    sequence_id: string;
    leads: RawLead | null;
    sequences: RawSequence;
  };
}

function repositoryError(operation: string, message: string): DataError {
  return new DataError("unknown", `${operation} failed: ${message}`);
}

/** Every unsent row, paged by id so the pages do not overlap. */
async function readUnsentMessages(): Promise<RawQueueRow[]> {
  const rows: RawQueueRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("messages")
      .select(QUEUE_COLUMNS)
      .in("status", ["scheduled", "sending", "failed"])
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw repositoryError("listQueue", error.message);

    const page = (data ?? []) as unknown as RawQueueRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  return rows;
}

/** Each mailbox's sent rows since `since`, counted as the claim counts them. */
async function countSentSince(
  mailboxIds: readonly string[],
  since: Date,
): Promise<Map<string, number>> {
  const counts = await Promise.all(
    mailboxIds.map(async (mailboxId) => {
      const { count, error } = await supabaseAdmin()
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("mailbox_id", mailboxId)
        // In-flight sends count too, by the time they were claimed.
        .or(
          `and(status.eq.sent,sent_at.gte.${since.toISOString()}),and(status.eq.sending,claimed_at.gte.${since.toISOString()})`,
        );

      if (error) throw repositoryError("listQueue sent count", error.message);
      return [mailboxId, count ?? 0] as const;
    }),
  );
  return new Map(counts);
}

/** Scheduled and sending by due time, then failed. */
function compareRows(a: QueueRow, b: QueueRow): number {
  const failed =
    Number(a.status === "failed") - Number(b.status === "failed");
  if (failed !== 0) return failed;
  const due = Date.parse(a.dueAt) - Date.parse(b.dueAt);
  if (due !== 0) return due;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Every unsent message with why it has not been sent. Reads only. */
export async function listQueue(): Promise<QueueData> {
  const [messages, mailboxes, settings] = await Promise.all([
    readUnsentMessages(),
    listMailboxes(),
    getSettings(),
  ]);

  const now = new Date();
  const mailboxById = new Map(mailboxes.map((mailbox) => [mailbox.id, mailbox]));
  const sentToday = await countSentSince(
    [...mailboxById.keys()],
    startOfZonedDay(now, settings.timezone),
  );

  const rows = messages.map((message): QueueRow => {
    const enrollment = message.enrollments;
    const sequence = enrollment.sequences;
    const lead = enrollment.leads;
    const mailboxId = message.mailbox_id ?? sequence.mailbox_id;
    const mailbox =
      mailboxId === null ? undefined : mailboxById.get(mailboxId);
    const leadEmail = lead?.email ?? null;

    const { state, reason } = describeQueueState(
      {
        status: message.status,
        error: message.error,
        claimedAt: message.claimed_at,
        scheduledAt: message.scheduled_at,
        nextAttemptAt: message.next_attempt_at,
        enrollmentStatus: enrollment.status,
        hasLead: lead !== null,
        leadEmail,
        sequenceStatus: sequence.status,
        sequencePaused: sequence.paused_at !== null,
        mailbox:
          mailbox === undefined
            ? null
            : {
                status: mailbox.status,
                nextSendNotBefore: mailbox.next_send_not_before,
                dailyCap: mailbox.daily_cap,
                sentToday: sentToday.get(mailbox.id) ?? 0,
              },
        timezone: sequence.timezone,
        windowDays: sequence.window_days,
        windowStart: sequence.window_start,
        windowEnd: sequence.window_end,
      },
      now,
    );

    return {
      id: message.id,
      enrollmentId: message.enrollment_id,
      leadName: lead?.full_name ?? null,
      email: leadEmail ?? message.to_email,
      sequenceId: enrollment.sequence_id,
      sequenceName: sequence.name,
      stepPosition: message.sequence_steps.position,
      mailboxAddress: mailbox?.address ?? null,
      dueAt: message.scheduled_at,
      status: message.status,
      state,
      reason,
    };
  });

  return { rows: rows.sort(compareRows), timeZone: settings.timezone };
}
