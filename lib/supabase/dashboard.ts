import "server-only";

import { dashboardPeriod } from "@/lib/dashboard/period";
import { computeDashboardStats, type SentMessage } from "@/lib/dashboard/stats";
import type {
  DashboardData,
  LoadDashboardInput,
} from "@/lib/dashboard/types";
import { summarizeSequences } from "@/lib/sequences/metrics";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { selectInBatches } from "@/lib/supabase/batch";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { listQueue } from "@/lib/supabase/queue";
import { listSequencesWithMetrics } from "@/lib/supabase/sequences";
import { getSettings } from "@/lib/supabase/settings";

/** Supabase caps every response at Max Rows (1,000 by default) with no error. */
const PAGE_SIZE = 1_000;

interface RawSentMessage {
  id: string;
  enrollment_id: string;
  sent_at: string;
}

async function readSentMessages(
  since: Date,
  mailboxId: string | null,
): Promise<SentMessage[]> {
  const messages: SentMessage[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabaseAdmin()
      .from("messages")
      .select("id,enrollment_id,sent_at")
      .eq("status", "sent")
      .gte("sent_at", since.toISOString());

    if (mailboxId !== null) query = query.eq("mailbox_id", mailboxId);

    const { data, error } = await query
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      throw new Error(`loadDashboard messages failed: ${error.message}`);
    }

    const page = (data ?? []) as unknown as RawSentMessage[];
    for (const row of page) {
      messages.push({
        id: row.id,
        enrollmentId: row.enrollment_id,
        sentAt: row.sent_at,
      });
    }
    if (page.length < PAGE_SIZE) break;
  }

  return messages;
}

/** The given messages that have at least one open event, proxy opens included. */
async function readOpenedMessageIds(
  messageIds: readonly string[],
): Promise<Set<string>> {
  const events = await selectInBatches<{ message_id: string }>(
    messageIds,
    "loadDashboard opens",
    (batch, from, to) =>
      supabaseAdmin()
        .from("events")
        .select("message_id")
        .in("message_id", batch)
        .eq("type", "open")
        .order("id", { ascending: true })
        .range(from, to),
  );
  return new Set(events.map((event) => event.message_id));
}

/** Matched by enrollment: a reply event may carry no `message_id`. */
async function readRepliedEnrollmentIds(
  enrollmentIds: readonly string[],
): Promise<Set<string>> {
  const events = await selectInBatches<{ enrollment_id: string }>(
    enrollmentIds,
    "loadDashboard replies",
    (batch, from, to) =>
      supabaseAdmin()
        .from("events")
        .select("enrollment_id")
        .in("enrollment_id", batch)
        .eq("type", "reply")
        .order("id", { ascending: true })
        .range(from, to),
  );
  return new Set(events.map((event) => event.enrollment_id));
}

/** An exact head count, so no rows are loaded. */
async function countContactsAdded(since: Date): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from("leads")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since.toISOString());

  if (error) {
    throw new Error(`loadDashboard contacts failed: ${error.message}`);
  }
  return count ?? 0;
}

/** The Dashboard stats. Reads only. An unknown mailbox id means every mailbox. */
export async function loadDashboard({
  view,
  mailboxId: requestedMailboxId,
  now = new Date(),
}: LoadDashboardInput): Promise<DashboardData> {
  const [settings, mailboxes] = await Promise.all([
    getSettings(),
    listMailboxes(),
  ]);
  const timeZone = settings.timezone;
  const mailbox =
    mailboxes.find((candidate) => candidate.id === requestedMailboxId) ?? null;
  const mailboxId = mailbox?.id ?? null;
  const period = dashboardPeriod(view, now, timeZone);

  const [messages, contactsAdded, sequences, queue] = await Promise.all([
    readSentMessages(period.since, mailboxId),
    countContactsAdded(period.since),
    listSequencesWithMetrics(),
    listQueue(),
  ]);

  const [openMessageIds, replyEnrollmentIds] = await Promise.all([
    readOpenedMessageIds([...new Set(messages.map((message) => message.id))]),
    readRepliedEnrollmentIds([
      ...new Set(messages.map((message) => message.enrollmentId)),
    ]),
  ]);

  const stats = computeDashboardStats({
    view,
    timeZone,
    period,
    messages,
    openMessageIds,
    replyEnrollmentIds,
  });

  const activeSequences = summarizeSequences(
    mailboxId === null
      ? sequences
      : sequences.filter((sequence) => sequence.mailbox_id === mailboxId),
  ).active;

  const queued = queue.rows.filter(
    (row) =>
      (row.status === "scheduled" || row.status === "sending") &&
      (mailbox === null || row.mailboxAddress === mailbox.address),
  ).length;

  return {
    view,
    mailboxId,
    mailboxes: mailboxes.map(({ id, address }) => ({ id, address })),
    timeZone,
    period: { contactsAdded, ...stats.period },
    current: { activeSequences, sentToday: stats.sentToday, queued },
    trend: stats.trend,
  };
}
