/**
 * The demo chat's data: the part of the tab's state the read tools need, and
 * those tools' reads over it. Client-safe; the server only ever sees a snapshot
 * that passed `chatSnapshotSchema`.
 */

import { z } from "zod";

import type { ChatDataSource } from "@/lib/chat/tools";
import { dashboardPeriod } from "@/lib/dashboard/period";
import { computeDashboardStats } from "@/lib/dashboard/stats";
import { startOfZonedDay } from "@/lib/engine/time-window";
import { latestReplyPerThread } from "@/lib/inbox/threads";
import type { InboxReplyRow } from "@/lib/inbox/types";
import { isReplyUnread, isThreadHidden } from "@/lib/inbox/unread";
import { deriveSendingStatus } from "@/lib/leads/status";
import { sanitizeSearchTerm } from "@/lib/lists/search";
import { groupListTree } from "@/lib/lists/tree";
import type { ListType } from "@/lib/lists/types";
import { computeSequenceMetrics, summarizeSequences } from "@/lib/sequences/metrics";
import { describeQueueState } from "@/lib/sequences/queue";
import type { QueueData, QueueRow } from "@/lib/sequences/queue-types";
import { deriveCurrentState } from "@/lib/sequences/state";
import type { SequenceListRow } from "@/lib/sequences/types";

import type { DemoState } from "./types";

/** Same as `CHAT_ROW_LIMIT`, whose module is server only. */
const ROW_LIMIT = 50;

/** Largest number of rows of each kind a snapshot may carry. */
const MAX = {
  folders: 100,
  lists: 100,
  leads: 500,
  companies: 300,
  mailboxes: 10,
  sequences: 100,
  enrollments: 1_000,
  messages: 1_500,
  events: 1_500,
  reads: 500,
  ids: 30,
} as const;

/** Longest value of each kind of text; the builder cuts to these. */
const LEN = {
  id: 80,
  time: 40,
  short: 200,
  email: 320,
  text: 500,
  bio: 600,
} as const;

const id = z.string().max(LEN.id);
const time = z.string().max(LEN.time);
const short = z.string().max(LEN.short);
const email = z.string().max(LEN.email);

const snapshotShape = z.strictObject({
  timeZone: z.string().max(64).refine(isTimeZone),
  folders: z
    .array(
      z.strictObject({
        id,
        name: short,
        type: z.enum(["leads", "companies"]),
        position: z.number().nullable(),
      }),
    )
    .max(MAX.folders),
  lists: z
    .array(
      z.strictObject({
        id,
        name: short,
        type: z.enum(["leads", "companies"]),
        folder_id: id.nullable(),
        position: z.number().nullable(),
      }),
    )
    .max(MAX.lists),
  leads: z
    .array(
      z.strictObject({
        id,
        full_name: short,
        email: email.nullable(),
        linkedin_url: z.string().max(LEN.text).nullable(),
        company: short.nullable(),
        job_title: short.nullable(),
        location: short.nullable(),
        priority: z.enum(["low", "medium", "high"]).nullable(),
        bio: z.string().max(LEN.bio).nullable(),
        created_at: time,
        list_ids: z.array(id).max(MAX.ids),
      }),
    )
    .max(MAX.leads),
  companies: z
    .array(
      z.strictObject({
        id,
        name: short,
        website: z.string().max(LEN.text).nullable(),
        location: short.nullable(),
        size: short.nullable(),
        bio: z.string().max(LEN.bio).nullable(),
        created_at: time,
        list_ids: z.array(id).max(MAX.ids),
        tags: z.array(short).max(MAX.ids),
      }),
    )
    .max(MAX.companies),
  mailboxes: z
    .array(
      z.strictObject({
        id,
        address: email,
        status: z.string().max(20),
        daily_cap: z.number().int().min(0),
        next_send_not_before: time.nullable(),
      }),
    )
    .max(MAX.mailboxes),
  sequences: z
    .array(
      z.strictObject({
        id,
        name: short,
        status: z.enum(["draft", "active", "completed"]),
        paused_at: time.nullable(),
        launched_at: time.nullable(),
        created_at: time.nullable(),
        mailbox_id: id.nullable(),
        timezone: z.string().max(64).refine(isTimeZone),
        window_days: z.array(z.number().int().min(1).max(7)).max(7),
        window_start: z.string().max(8),
        window_end: z.string().max(8),
      }),
    )
    .max(MAX.sequences),
  enrollments: z
    .array(
      z.strictObject({
        id,
        sequence_id: id,
        lead_id: id.nullable(),
        status: z.enum([
          "active",
          "replied",
          "bounced",
          "completed",
          "stopped",
        ]),
      }),
    )
    .max(MAX.enrollments),
  messages: z
    .array(
      z.strictObject({
        id,
        enrollment_id: id,
        sequence_id: id,
        step_position: z.number().int().min(0).max(100),
        mailbox_id: id,
        to_email: email,
        status: z.enum([
          "scheduled",
          "sending",
          "sent",
          "failed",
          "cancelled",
        ]),
        scheduled_at: time,
        sent_at: time.nullable(),
        thread_id: id.nullable(),
        error: short.nullable(),
      }),
    )
    .max(MAX.messages),
  events: z
    .array(
      z.strictObject({
        id,
        enrollment_id: id,
        message_id: id,
        type: z.enum(["open", "reply", "bounce"]),
        occurred_at: time,
        snippet: z.string().max(LEN.text).nullable(),
      }),
    )
    .max(MAX.events),
  threadReads: z
    .array(z.strictObject({ thread_id: id, read_at: time }))
    .max(MAX.reads),
  threadHidden: z
    .array(z.strictObject({ thread_id: id, hidden_at: time }))
    .max(MAX.reads),
});

export const chatSnapshotSchema = snapshotShape;
export type ChatSnapshot = z.infer<typeof snapshotShape>;

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function cut(value: string, max: number): string {
  return value.slice(0, max);
}

function cutOrNull(value: string | null, max: number): string | null {
  return value === null ? null : value.slice(0, max);
}

/** Cuts the tab's state down to what the tools read. No email bodies. */
export function buildChatSnapshot(state: DemoState): ChatSnapshot {
  const tagNames = new Map(state.tags.map((tag) => [tag.id, tag.name]));
  return {
    timeZone: state.settings.timezone,
    folders: state.folders.slice(0, MAX.folders).map((folder) => ({
      id: folder.id,
      name: cut(folder.name, LEN.short),
      type: folder.type,
      position: folder.position,
    })),
    lists: state.lists.slice(0, MAX.lists).map((list) => ({
      id: list.id,
      name: cut(list.name, LEN.short),
      type: list.type,
      folder_id: list.folder_id,
      position: list.position,
    })),
    leads: state.leads.slice(0, MAX.leads).map((lead) => ({
      id: lead.id,
      full_name: cut(lead.full_name, LEN.short),
      email: cutOrNull(lead.email, LEN.email),
      linkedin_url: cutOrNull(lead.linkedin_url, LEN.text),
      company: cutOrNull(lead.company, LEN.short),
      job_title: cutOrNull(lead.job_title, LEN.short),
      location: cutOrNull(lead.location, LEN.short),
      priority: lead.priority,
      bio: cutOrNull(lead.bio, LEN.bio),
      created_at: lead.created_at,
      list_ids: lead.list_ids.slice(0, MAX.ids),
    })),
    // Records on no list only back a popup, as in the real chatbox.
    companies: state.companies
      .filter((company) => company.list_ids.length > 0)
      .slice(0, MAX.companies)
      .map((company) => ({
      id: company.id,
      name: cut(company.name, LEN.short),
      website: cutOrNull(company.website, LEN.text),
      location: cutOrNull(company.location, LEN.short),
      size: cutOrNull(company.size, LEN.short),
      bio: cutOrNull(company.bio, LEN.bio),
      created_at: company.created_at,
      list_ids: company.list_ids.slice(0, MAX.ids),
      // The names as the tags are now; a deleted tag drops out.
      tags: company.tags
        .flatMap((tag) => tagNames.get(tag.id) ?? [])
        .slice(0, MAX.ids)
        .map((name) => cut(name, LEN.short)),
    })),
    mailboxes: state.mailboxes.slice(0, MAX.mailboxes).map((mailbox) => ({
      id: mailbox.id,
      address: cut(mailbox.address, LEN.email),
      status: mailbox.status,
      daily_cap: mailbox.daily_cap,
      next_send_not_before: mailbox.next_send_not_before,
    })),
    sequences: state.sequences.slice(0, MAX.sequences).map((row) => ({
      id: row.id,
      name: cut(row.name, LEN.short),
      status: row.status,
      paused_at: row.paused_at,
      launched_at: row.launched_at,
      created_at: row.created_at,
      mailbox_id: row.mailbox_id,
      timezone: row.timezone,
      window_days: row.window_days,
      window_start: row.window_start,
      window_end: row.window_end,
    })),
    enrollments: state.enrollments.slice(-MAX.enrollments).map((row) => ({
      id: row.id,
      sequence_id: row.sequence_id,
      lead_id: row.lead_id,
      status: row.status,
    })),
    messages: state.messages.slice(-MAX.messages).map((row) => ({
      id: row.id,
      enrollment_id: row.enrollment_id,
      sequence_id: row.sequence_id,
      step_position: row.step_position,
      mailbox_id: row.mailbox_id,
      to_email: cut(row.to_email, LEN.email),
      status: row.status,
      scheduled_at: row.scheduled_at,
      sent_at: row.sent_at,
      thread_id: row.thread_id,
      error: cutOrNull(row.error, LEN.short),
    })),
    events: state.events.slice(-MAX.events).map((row) => ({
      id: row.id,
      enrollment_id: row.enrollment_id,
      message_id: row.message_id,
      type: row.type,
      occurred_at: row.occurred_at,
      snippet:
        row.type === "reply" ? cutOrNull(row.snippet, LEN.text) : null,
    })),
    threadReads: Object.entries(state.threadReads)
      .slice(-MAX.reads)
      .map(([thread_id, read_at]) => ({ thread_id, read_at })),
    threadHidden: Object.entries(state.threadHidden)
      .slice(-MAX.reads)
      .map(([thread_id, hidden_at]) => ({ thread_id, hidden_at })),
  };
}

function contains(value: string | null, wanted: string | undefined): boolean {
  const needle = sanitizeSearchTerm(wanted ?? "")?.toLowerCase();
  if (needle === undefined) return true;
  return value !== null && value.toLowerCase().includes(needle);
}

/**
 * The ids of the named items a filter means: exact names, else containing
 * ones. Null without a filter; a note when nothing is named like it.
 */
function namedIds(
  kind: string,
  items: readonly { id: string; name: string }[],
  wanted: string | undefined,
): { ids: Set<string> | null; note?: string } {
  const needle = sanitizeSearchTerm(wanted ?? "")?.toLowerCase();
  if (needle === undefined) return { ids: null };
  const exact = items.filter((item) => item.name.toLowerCase() === needle);
  const matched =
    exact.length > 0
      ? exact
      : items.filter((item) => item.name.toLowerCase().includes(needle));
  if (matched.length > 0) return { ids: new Set(matched.map((item) => item.id)) };
  const names = items.slice(0, ROW_LIMIT).map((item) => item.name);
  return {
    ids: new Set(),
    note: `No ${kind} is named like "${wanted}". Existing: ${names.join(", ") || "none"}.`,
  };
}

/** The tools' reads over one snapshot, as of `now`. */
export function snapshotSource(
  snapshot: ChatSnapshot,
  now: Date = new Date(),
): ChatDataSource {
  const { timeZone } = snapshot;
  const listsOf = (type: ListType) =>
    snapshot.lists.filter((list) => list.type === type);
  const listNames = new Map(snapshot.lists.map((l) => [l.id, l.name]));
  const namesOf = (ids: readonly string[]) =>
    ids.flatMap((listId) => listNames.get(listId) ?? []);

  const leads = new Map(snapshot.leads.map((lead) => [lead.id, lead]));
  const sequences = new Map(snapshot.sequences.map((s) => [s.id, s]));
  const enrollments = new Map(snapshot.enrollments.map((e) => [e.id, e]));
  const messages = new Map(snapshot.messages.map((m) => [m.id, m]));
  const mailboxes = new Map(snapshot.mailboxes.map((m) => [m.id, m]));
  const idsOfType = (type: "open" | "reply") =>
    snapshot.events.filter((event) => event.type === type);
  const openMessageIds = new Set(idsOfType("open").map((e) => e.message_id));
  const replyEnrollmentIds = new Set(
    idsOfType("reply").map((e) => e.enrollment_id),
  );

  function queue(): QueueData {
    const dayStart = startOfZonedDay(now, timeZone).getTime();
    const sentToday = new Map<string, number>();
    for (const message of snapshot.messages) {
      if (message.status !== "sent" || message.sent_at === null) continue;
      if (Date.parse(message.sent_at) < dayStart) continue;
      sentToday.set(
        message.mailbox_id,
        (sentToday.get(message.mailbox_id) ?? 0) + 1,
      );
    }

    const rows: QueueRow[] = [];
    for (const message of snapshot.messages) {
      const status = message.status;
      if (status === "sent" || status === "cancelled") continue;
      const enrollment = enrollments.get(message.enrollment_id);
      const sequence = sequences.get(message.sequence_id);
      if (enrollment === undefined || sequence === undefined) continue;
      const lead =
        enrollment.lead_id === null ? undefined : leads.get(enrollment.lead_id);
      const mailbox = mailboxes.get(message.mailbox_id);
      const leadEmail = lead?.email ?? null;

      const { state, reason } = describeQueueState(
        {
          status,
          error: message.error,
          claimedAt: null,
          scheduledAt: message.scheduled_at,
          nextAttemptAt: null,
          enrollmentStatus: enrollment.status,
          hasLead: lead !== undefined,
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
      rows.push({
        id: message.id,
        enrollmentId: message.enrollment_id,
        leadName: lead?.full_name ?? null,
        email: leadEmail ?? message.to_email,
        sequenceId: sequence.id,
        sequenceName: sequence.name,
        stepPosition: message.step_position,
        mailboxAddress: mailbox?.address ?? null,
        dueAt: message.scheduled_at,
        status,
        state,
        reason,
      });
    }

    rows.sort(
      (a, b) =>
        Number(a.status === "failed") - Number(b.status === "failed") ||
        Date.parse(a.dueAt) - Date.parse(b.dueAt),
    );
    return { rows, timeZone };
  }

  /** Newest first. The rows carry only what the tools read. */
  function sequenceRows(): SequenceListRow[] {
    const metrics = computeSequenceMetrics({
      sequenceIds: snapshot.sequences.map((s) => s.id),
      sentMessages: snapshot.messages.filter((m) => m.status === "sent"),
      openMessageIds,
      replyEnrollmentIds,
      scheduledCountBySequence: snapshot.messages.reduce(
        (counts, m) =>
          m.status === "scheduled"
            ? counts.set(m.sequence_id, (counts.get(m.sequence_id) ?? 0) + 1)
            : counts,
        new Map<string, number>(),
      ),
    });

    return [...snapshot.sequences]
      .sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? ""))
      .map((sequence) => {
        const own = snapshot.messages.filter(
          (m) =>
            m.sequence_id === sequence.id &&
            (m.status === "sent" || m.status === "scheduled"),
        );
        const sent = own.filter((m) => m.status === "sent").length;
        const rowMetrics = metrics.get(sequence.id)!;
        return {
          ...sequence,
          metrics: rowMetrics,
          current_state: deriveCurrentState({
            status: sequence.status,
            paused_at: sequence.paused_at,
            scheduled_ats: own
              .filter((m) => m.status === "scheduled")
              .map((m) => m.scheduled_at),
            sent_count: rowMetrics.sent,
            active_enrollment_count: snapshot.enrollments.filter(
              (e) => e.sequence_id === sequence.id && e.status === "active",
            ).length,
            now,
          }),
          progression: {
            steps: [],
            sent_messages: sent,
            total_messages: own.length,
            complete: own.length > 0 && sent === own.length,
          },
        } as unknown as SequenceListRow;
      });
  }

  function replies(): InboxReplyRow[] {
    const reads = new Map(
      snapshot.threadReads.map((r) => [r.thread_id, r.read_at]),
    );
    const rows = idsOfType("reply").flatMap((event): InboxReplyRow[] => {
      const message = messages.get(event.message_id);
      const enrollment = enrollments.get(event.enrollment_id);
      const sequence =
        enrollment === undefined
          ? undefined
          : sequences.get(enrollment.sequence_id);
      const threadId = message?.thread_id;
      if (!message || !enrollment || !sequence || !threadId) return [];
      const lead =
        enrollment.lead_id === null ? undefined : leads.get(enrollment.lead_id);
      return [
        {
          id: event.id,
          occurredAt: event.occurred_at,
          threadId,
          messageId: message.id,
          enrollmentId: enrollment.id,
          sequenceId: sequence.id,
          sequenceName: sequence.name,
          senderName: lead?.full_name ?? null,
          senderEmail: lead?.email ?? message.to_email,
          unread: isReplyUnread(
            event.occurred_at,
            reads.get(threadId) ?? null,
          ),
        },
      ];
    });
    rows.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
    const hidden = new Map(
      snapshot.threadHidden.map((r) => [r.thread_id, r.hidden_at]),
    );
    return latestReplyPerThread(rows).filter(
      (row) => !isThreadHidden(row.occurredAt, hidden.get(row.threadId)),
    );
  }

  return {
    searchContacts: async (filters) => {
      const list = namedIds("list", listsOf("leads"), filters.list);
      const found = snapshot.leads
        .filter(
          (lead) =>
            contains(lead.full_name, filters.name) &&
            contains(lead.company, filters.company) &&
            contains(lead.job_title, filters.jobTitle) &&
            contains(lead.location, filters.location) &&
            (list.ids === null ||
              lead.list_ids.some((listId) => list.ids?.has(listId))),
        )
        .sort((a, b) => a.full_name.localeCompare(b.full_name));
      const from = ((filters.page ?? 1) - 1) * ROW_LIMIT;

      return {
        total: found.length,
        note: list.note,
        rows: found
          .slice(from, from + ROW_LIMIT)
          .map(({ list_ids, ...lead }) => {
            // The same rule as the People page: the last one is the latest.
            const latest = snapshot.enrollments.findLast(
              (e) => e.lead_id === lead.id,
            );
            return {
              ...lead,
              lists: namesOf(list_ids),
              sending_status: deriveSendingStatus(
                latest === undefined
                  ? null
                  : { id: latest.id, status: latest.status, created_at: "" },
              ),
            };
          }),
      };
    },

    searchCompanies: async (filters) => {
      const list = namedIds("list", listsOf("companies"), filters.list);
      const tagNames = [...new Set(snapshot.companies.flatMap((c) => c.tags))];
      const tag = namedIds(
        "tag",
        tagNames.map((name) => ({ id: name, name })),
        filters.tag,
      );
      const found = snapshot.companies
        .filter(
          (company) =>
            contains(company.name, filters.name) &&
            contains(company.location, filters.location) &&
            (list.ids === null ||
              company.list_ids.some((listId) => list.ids?.has(listId))) &&
            (tag.ids === null ||
              company.tags.some((name) => tag.ids?.has(name))),
        )
        .sort((a, b) => a.name.localeCompare(b.name));

      return {
        total: found.length,
        note: list.note ?? tag.note,
        rows: found.slice(0, ROW_LIMIT).map(({ list_ids, ...company }) => ({
          ...company,
          lists: namesOf(list_ids),
        })),
      };
    },

    getContact: async (contactId) => leads.get(contactId) ?? null,

    getListTree: async (type) => {
      const members =
        type === "leads" ? snapshot.leads : snapshot.companies;
      return groupListTree(
        snapshot.folders
          .filter((folder) => folder.type === type)
          .map((folder) => ({ ...folder, color: null })),
        listsOf(type).map((list) => ({
          ...list,
          member_count: members.filter((m) => m.list_ids.includes(list.id))
            .length,
        })),
      );
    },

    listQueue: async () => queue(),
    listSequences: async () => sequenceRows(),
    listReplies: async () => replies(),
    readReplySnippets: async (ids) => {
      const wanted = new Set(ids);
      return new Map(
        snapshot.events.flatMap((event) =>
          wanted.has(event.id) && event.snippet !== null
            ? [[event.id, event.snippet] as const]
            : [],
        ),
      );
    },
    getTimeZone: async () => timeZone,
    listMailboxes: async () =>
      snapshot.mailboxes.map(({ id, address }) => ({ id, address })),

    loadDashboard: async ({ view, mailboxId }) => {
      const mailbox =
        mailboxId === null ? undefined : mailboxes.get(mailboxId);
      const period = dashboardPeriod(view, now, timeZone);
      const sent = snapshot.messages.flatMap((m) =>
        m.status === "sent" &&
        m.sent_at !== null &&
        Date.parse(m.sent_at) >= period.since.getTime() &&
        (mailbox === undefined || m.mailbox_id === mailbox.id)
          ? [{ id: m.id, enrollmentId: m.enrollment_id, sentAt: m.sent_at }]
          : [],
      );
      const stats = computeDashboardStats({
        view,
        timeZone,
        period,
        messages: sent,
        openMessageIds,
        replyEnrollmentIds,
      });
      const contactsAdded = snapshot.leads.filter(
        (lead) => Date.parse(lead.created_at) >= period.since.getTime(),
      ).length;

      return {
        view,
        mailboxId: mailbox?.id ?? null,
        mailboxes: snapshot.mailboxes.map(({ id, address }) => ({
          id,
          address,
        })),
        timeZone,
        period: { contactsAdded, ...stats.period },
        current: {
          activeSequences: summarizeSequences(
            sequenceRows().filter(
              (row) => mailbox === undefined || row.mailbox_id === mailbox.id,
            ),
          ).active,
          sentToday: stats.sentToday,
          queued: queue().rows.filter(
            (row) =>
              row.status !== "failed" &&
              (mailbox === undefined ||
                row.mailboxAddress === mailbox.address),
          ).length,
        },
        trend: stats.trend,
      };
    },
  };
}
