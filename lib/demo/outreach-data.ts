/**
 * The Outreach screens' read models, derived from the demo state the way the
 * repositories in `lib/supabase/*` derive them from the database. Pure and
 * client-safe.
 */

import { dashboardPeriod } from "@/lib/dashboard/period";
import { computeDashboardStats } from "@/lib/dashboard/stats";
import type { DashboardView, TrendBucket } from "@/lib/dashboard/types";
import {
  buildEngagementMessages,
  type EngagementStepInput,
} from "@/lib/engagement/messages";
import type {
  EngagementEventInput,
  EngagementMessage,
  SequenceContactInput,
} from "@/lib/engagement/types";
import { startOfZonedDay } from "@/lib/engine/time-window";
import {
  latestReplyPerThread,
  orderByLatestActivity,
} from "@/lib/inbox/threads";
import type { InboxReplyRow, InboxSequenceOption } from "@/lib/inbox/types";
import { isReplyUnread, isThreadHidden } from "@/lib/inbox/unread";
import { groupListTree } from "@/lib/lists/tree";
import type { ListTree } from "@/lib/lists/types";
import { computeSequenceMetrics } from "@/lib/sequences/metrics";
import { overrideKey } from "@/lib/sequences/overrides";
import { describeQueueState } from "@/lib/sequences/queue";
import type {
  QueueData,
  QueueRow,
  QueueStatus,
} from "@/lib/sequences/queue-types";
import { deriveCurrentState } from "@/lib/sequences/state";
import type {
  AudienceLead,
  AudienceSignals,
  SequenceDetail,
  SequenceListRow,
  SequenceProgression,
  SequenceRow,
} from "@/lib/sequences/types";
import type { TemplateRow } from "@/lib/templates/types";

import type { DemoState } from "./types";

const DAY_MS = 86_400_000;
const WARNING_DAYS = 30;

function progressionFor(
  state: DemoState,
  sequenceId: string,
): SequenceProgression {
  const positions = state.steps
    .filter((step) => step.sequence_id === sequenceId)
    .map((step) => step.position)
    .sort((a, b) => a - b);

  const steps = positions.map((position) => {
    const messages = state.messages.filter(
      (message) =>
        message.sequence_id === sequenceId &&
        message.step_position === position &&
        (message.status === "sent" || message.status === "scheduled"),
    );
    return {
      position,
      sent: messages.filter((message) => message.status === "sent").length,
      total: messages.length,
    };
  });

  const sent = steps.reduce((sum, step) => sum + step.sent, 0);
  const total = steps.reduce((sum, step) => sum + step.total, 0);
  return {
    steps,
    sent_messages: sent,
    total_messages: total,
    complete: total > 0 && sent === total,
  };
}

function listRow(
  state: DemoState,
  sequence: SequenceRow,
  now: Date,
): SequenceListRow {
  const messages = state.messages.filter(
    (message) => message.sequence_id === sequence.id,
  );
  const enrollments = state.enrollments.filter(
    (enrollment) => enrollment.sequence_id === sequence.id,
  );
  const enrollmentIds = new Set(enrollments.map((row) => row.id));
  const sent = messages.filter((message) => message.status === "sent");
  const scheduled = messages.filter((message) => message.status === "scheduled");

  const openMessageIds = new Set(
    state.events
      .filter((event) => event.type === "open")
      .map((event) => event.message_id),
  );
  const replyEnrollmentIds = new Set(
    state.events
      .filter(
        (event) =>
          event.type === "reply" && enrollmentIds.has(event.enrollment_id),
      )
      .map((event) => event.enrollment_id),
  );

  const metrics = computeSequenceMetrics({
    sequenceIds: [sequence.id],
    sentMessages: sent,
    openMessageIds,
    replyEnrollmentIds,
    scheduledCountBySequence: new Map([[sequence.id, scheduled.length]]),
  }).get(sequence.id)!;

  return {
    ...sequence,
    metrics,
    current_state: deriveCurrentState({
      status: sequence.status,
      paused_at: sequence.paused_at,
      scheduled_ats: scheduled.map((message) => message.scheduled_at),
      sent_count: metrics.sent,
      active_enrollment_count: enrollments.filter(
        (row) => row.status === "active",
      ).length,
      now,
    }),
    progression: progressionFor(state, sequence.id),
  };
}

/** Newest first, like `listSequencesWithMetrics`. */
export function demoSequenceRows(
  state: DemoState,
  now: Date = new Date(),
): SequenceListRow[] {
  return [...state.sequences]
    .sort(
      (a, b) =>
        (b.created_at ?? "").localeCompare(a.created_at ?? "") ||
        b.id.localeCompare(a.id),
    )
    .map((sequence) => listRow(state, sequence, now));
}

export function demoSequenceDetail(
  state: DemoState,
  id: string,
  now: Date = new Date(),
): SequenceDetail | null {
  const sequence = state.sequences.find((row) => row.id === id);
  if (sequence === undefined) return null;

  const row = listRow(state, sequence, now);
  const enrollments = state.enrollments.filter((e) => e.sequence_id === id);
  const templateName = new Map(state.templates.map((t) => [t.id, t.name]));

  return {
    sequence,
    steps: state.steps
      .filter((step) => step.sequence_id === id)
      .sort((a, b) => a.position - b.position)
      .map((step) => ({
        ...step,
        template_name:
          step.template_id === null
            ? null
            : (templateName.get(step.template_id) ?? null),
      })),
    metrics: row.metrics,
    current_state: row.current_state,
    active_enrollments: enrollments.filter((e) => e.status === "active").length,
    total_enrollments: enrollments.length,
  };
}

export function demoSentToday(state: DemoState, now: Date = new Date()): number {
  const since = startOfZonedDay(now, state.settings.timezone).getTime();
  return state.messages.filter(
    (message) =>
      message.status === "sent" &&
      message.sent_at !== null &&
      Date.parse(message.sent_at) >= since,
  ).length;
}

export function demoTrend(
  state: DemoState,
  view: DashboardView,
  now: Date = new Date(),
): TrendBucket[] {
  const timeZone = state.settings.timezone;
  const period = dashboardPeriod(view, now, timeZone);

  return computeDashboardStats({
    view,
    timeZone,
    period,
    messages: state.messages.flatMap((message) =>
      message.status === "sent" &&
      message.sent_at !== null &&
      Date.parse(message.sent_at) >= period.since.getTime()
        ? [
            {
              id: message.id,
              enrollmentId: message.enrollment_id,
              sentAt: message.sent_at,
            },
          ]
        : [],
    ),
    openMessageIds: new Set(
      state.events
        .filter((event) => event.type === "open")
        .map((event) => event.message_id),
    ),
    replyEnrollmentIds: new Set(
      state.events
        .filter((event) => event.type === "reply")
        .map((event) => event.enrollment_id),
    ),
  }).trend;
}

export function demoQueue(state: DemoState, now: Date = new Date()): QueueData {
  const timeZone = state.settings.timezone;
  const leads = new Map(state.leads.map((lead) => [lead.id, lead]));
  const mailboxes = new Map(state.mailboxes.map((row) => [row.id, row]));
  const sequences = new Map(state.sequences.map((row) => [row.id, row]));
  const enrollments = new Map(state.enrollments.map((row) => [row.id, row]));
  const since = startOfZonedDay(now, timeZone).getTime();

  const rows = state.messages.flatMap((message): QueueRow[] => {
    if (
      message.status !== "scheduled" &&
      message.status !== "sending" &&
      message.status !== "failed"
    ) {
      return [];
    }
    const enrollment = enrollments.get(message.enrollment_id);
    const sequence = sequences.get(message.sequence_id);
    if (enrollment === undefined || sequence === undefined) return [];

    const status: QueueStatus = message.status;
    const lead =
      enrollment.lead_id === null ? undefined : leads.get(enrollment.lead_id);
    const mailbox = mailboxes.get(message.mailbox_id);
    const leadEmail = lead?.email ?? null;

    const { state: queueState, reason } = describeQueueState(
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
                sentToday: state.messages.filter(
                  (other) =>
                    other.mailbox_id === mailbox.id &&
                    other.status === "sent" &&
                    other.sent_at !== null &&
                    Date.parse(other.sent_at) >= since,
                ).length,
              },
        timezone: sequence.timezone,
        windowDays: sequence.window_days,
        windowStart: sequence.window_start,
        windowEnd: sequence.window_end,
      },
      now,
    );

    return [
      {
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
        state: queueState,
        reason,
      },
    ];
  });

  rows.sort(
    (a, b) =>
      Number(a.status === "failed") - Number(b.status === "failed") ||
      Date.parse(a.dueAt) - Date.parse(b.dueAt) ||
      a.id.localeCompare(b.id),
  );
  return { rows, timeZone };
}

export function demoSequenceOptions(state: DemoState): InboxSequenceOption[] {
  return state.sequences
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export function demoInboxReplies(
  state: DemoState,
  sequenceId: string | null,
): InboxReplyRow[] {
  const messages = new Map(state.messages.map((row) => [row.id, row]));
  const enrollments = new Map(state.enrollments.map((row) => [row.id, row]));
  const sequences = new Map(state.sequences.map((row) => [row.id, row]));
  const leads = new Map(state.leads.map((row) => [row.id, row]));

  const replies = state.events
    .filter((event) => event.type === "reply")
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
    .flatMap((event): InboxReplyRow[] => {
      const message = messages.get(event.message_id);
      const enrollment = enrollments.get(event.enrollment_id);
      if (message === undefined || enrollment === undefined) return [];
      const sequence = sequences.get(enrollment.sequence_id);
      const threadId = message.thread_id;
      if (sequence === undefined || threadId === null) return [];
      if (sequenceId !== null && sequence.id !== sequenceId) return [];
      const lead =
        enrollment.lead_id === null
          ? undefined
          : leads.get(enrollment.lead_id);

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
            state.threadReads[threadId] ?? null,
          ),
        },
      ];
    });

  const shown = latestReplyPerThread(replies).filter(
    (reply) =>
      !isThreadHidden(reply.occurredAt, state.threadHidden[reply.threadId]),
  );
  const sentAt = new Map<string, string>();
  for (const thread of state.threads) {
    // Messages are oldest first, so the last of the owner's wins.
    for (const message of thread.messages) {
      if (message.isOwn) sentAt.set(thread.threadId, message.date);
    }
  }
  return orderByLatestActivity(shown, sentAt);
}

export function demoUnreadCount(state: DemoState): number {
  return demoInboxReplies(state, null).filter((reply) => reply.unread).length;
}

export function demoEngagement(
  state: DemoState,
  sequenceId: string,
): { contacts: SequenceContactInput[]; events: EngagementEventInput[] } {
  const sequence = state.sequences.find((row) => row.id === sequenceId);
  const leads = new Map(state.leads.map((row) => [row.id, row]));

  const contacts = state.enrollments
    .filter((enrollment) => enrollment.sequence_id === sequenceId)
    .flatMap((enrollment): SequenceContactInput[] => {
      const lead =
        enrollment.lead_id === null
          ? undefined
          : leads.get(enrollment.lead_id);
      const email =
        lead?.email ??
        state.messages.find((m) => m.enrollment_id === enrollment.id)?.to_email;
      return email === undefined
        ? []
        : [
            {
              enrollmentId: enrollment.id,
              name: lead?.full_name ?? null,
              email,
            },
          ];
    });

  const byEnrollment = new Map(contacts.map((c) => [c.enrollmentId, c]));
  const events = state.events.flatMap((event): EngagementEventInput[] => {
    const contact = byEnrollment.get(event.enrollment_id);
    if (contact === undefined || sequence === undefined) return [];
    if (event.type !== "open" && event.type !== "reply") return [];
    return [
      {
        enrollmentId: event.enrollment_id,
        type: event.type,
        occurredAt: event.occurred_at,
        probableProxy: event.probable_proxy,
        sequenceId,
        sequenceName: sequence.name,
        name: contact.name,
        email: contact.email,
      },
    ];
  });

  return { contacts, events };
}

/** Null when the enrollment is not in this sequence. */
export function demoEnrollmentPreviews(
  state: DemoState,
  sequenceId: string,
  enrollmentId: string,
): EngagementMessage[] | null {
  const enrollment = state.enrollments.find(
    (row) => row.id === enrollmentId && row.sequence_id === sequenceId,
  );
  if (enrollment === undefined) return null;

  const steps: EngagementStepInput[] = state.steps.filter(
    (step) => step.sequence_id === sequenceId,
  );
  const stepId = new Map(
    state.steps
      .filter((step) => step.sequence_id === sequenceId)
      .map((step) => [step.position, step.id]),
  );
  const lead = state.leads.find((row) => row.id === enrollment.lead_id);
  const sequence = state.sequences.find((row) => row.id === sequenceId);
  const mailbox = state.mailboxes.find((row) => row.id === sequence?.mailbox_id);

  return buildEngagementMessages({
    steps,
    templates: state.templates,
    messages: state.messages
      .filter((message) => message.enrollment_id === enrollmentId)
      .map((message) => ({
        id: message.id,
        step_id: stepId.get(message.step_position) ?? "",
        status: message.status,
        scheduled_at: message.scheduled_at,
        sent_at: message.sent_at,
        rendered_subject: message.subject || null,
        rendered_body: message.html || null,
        rendered_body_text: message.text || null,
      })),
    overrides: demoOverrides(state, sequenceId),
    lead: {
      id: enrollment.lead_id ?? "",
      full_name: lead?.full_name ?? null,
      company: lead?.company ?? null,
      job_title: lead?.job_title ?? null,
    },
    enrollmentActive: enrollment.status === "active",
    signatureHtml: mailbox?.signature ?? null,
  });
}

export function demoOverrides(state: DemoState, sequenceId: string) {
  return new Map(
    state.overrides
      .filter((row) => row.sequence_id === sequenceId)
      .map((row) => [
        overrideKey(row.step_position, row.lead_id),
        { subject: row.subject, body: row.body },
      ]),
  );
}

/** The leads sidebar tree, with member counts. */
export function demoLeadListTree(state: DemoState): ListTree {
  return groupListTree(
    state.folders.filter((folder) => folder.type === "leads"),
    state.lists
      .filter((list) => list.type === "leads")
      .map((list) => ({
        ...list,
        member_count: state.leads.filter((lead) =>
          lead.list_ids.includes(list.id),
        ).length,
      })),
  );
}

/** Templates without open rates, as the sequence wizard loads them. */
export function demoWizardTemplates(state: DemoState): TemplateRow[] {
  return state.templates.map((template) => ({
    ...template,
    open_rate: { sent: 0, opened: 0, rate: null },
  }));
}

export function demoAudienceLead(
  lead: DemoState["leads"][number],
  listIds: readonly string[] = lead.list_ids,
): AudienceLead {
  return {
    id: lead.id,
    full_name: lead.full_name,
    email: lead.email,
    company: lead.company,
    job_title: lead.job_title,
    phone: lead.phone,
    location: lead.location,
    linkedin_url: lead.linkedin_url,
    list_ids: [...listIds],
  };
}

export function demoAudienceSignals(
  state: DemoState,
  now: Date,
): AudienceSignals {
  const bouncedEnrollments = new Set([
    ...state.enrollments.flatMap((row) =>
      row.status === "bounced" ? [row.id] : [],
    ),
    ...state.events.flatMap((event) =>
      event.type === "bounce" ? [event.enrollment_id] : [],
    ),
  ]);
  const bouncedLeadIds = new Set(
    state.enrollments.flatMap((row) =>
      bouncedEnrollments.has(row.id) ? [row.lead_id] : [],
    ),
  );
  const bouncedEmails = new Set(
    state.leads.flatMap((lead) =>
      lead.email !== null && bouncedLeadIds.has(lead.id)
        ? [lead.email.trim().toLowerCase()]
        : [],
    ),
  );
  const leadByEnrollment = new Map(
    state.enrollments.map((row) => [row.id, row.lead_id]),
  );
  const lastSentAtByLeadId = new Map<string, string>();
  const cutoff = now.getTime() - WARNING_DAYS * DAY_MS;

  for (const message of state.messages) {
    const leadId = leadByEnrollment.get(message.enrollment_id);
    if (message.status !== "sent" || message.sent_at === null) continue;
    if (leadId === null || leadId === undefined) continue;
    if (Date.parse(message.sent_at) < cutoff) continue;
    const previous = lastSentAtByLeadId.get(leadId);
    if (previous === undefined || message.sent_at > previous) {
      lastSentAtByLeadId.set(leadId, message.sent_at);
    }
  }

  return {
    bouncedEmails,
    activeEnrollmentLeadIds: new Set(
      state.enrollments.flatMap((row) =>
        row.status === "active" && row.lead_id !== null ? [row.lead_id] : [],
      ),
    ),
    lastSentAtByLeadId,
    warningDays: WARNING_DAYS,
  };
}
