/** The Dashboard stats over the tab's data, by `lib/supabase/dashboard.ts` rules. */

import { dashboardPeriod } from "@/lib/dashboard/period";
import { computeDashboardStats } from "@/lib/dashboard/stats";
import type { DashboardData, DashboardView } from "@/lib/dashboard/types";

import type { DemoState } from "./types";

export function buildDemoDashboard(
  state: DemoState,
  input: { view: DashboardView; mailboxId: string | null; now: Date },
): DashboardData {
  const { view, now } = input;
  const timeZone = state.settings.timezone;
  const mailboxId =
    state.mailboxes.find((mailbox) => mailbox.id === input.mailboxId)?.id ??
    null;
  const inMailbox = (id: string | null) =>
    mailboxId === null || id === mailboxId;
  const period = dashboardPeriod(view, now, timeZone);

  const messages = state.messages.flatMap((message) =>
    message.status === "sent" &&
    message.sent_at !== null &&
    Date.parse(message.sent_at) >= period.since.getTime() &&
    inMailbox(message.mailbox_id)
      ? [
          {
            id: message.id,
            enrollmentId: message.enrollment_id,
            sentAt: message.sent_at,
          },
        ]
      : [],
  );

  const stats = computeDashboardStats({
    view,
    timeZone,
    period,
    messages,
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
  });

  // Active: launched, not completed, and not every created message sent.
  const activeSequences = state.sequences.filter((sequence) => {
    if (sequence.status !== "active" || !inMailbox(sequence.mailbox_id)) {
      return false;
    }
    const created = state.messages.filter(
      (message) =>
        message.sequence_id === sequence.id &&
        (message.status === "scheduled" || message.status === "sent"),
    );
    return (
      created.length === 0 ||
      created.some((message) => message.status !== "sent")
    );
  }).length;

  return {
    view,
    mailboxId,
    mailboxes: state.mailboxes.map(({ id, address }) => ({ id, address })),
    timeZone,
    period: {
      contactsAdded: state.leads.filter(
        (lead) =>
          lead.created_at !== null &&
          Date.parse(lead.created_at) >= period.since.getTime(),
      ).length,
      ...stats.period,
    },
    current: {
      activeSequences,
      sentToday: stats.sentToday,
      queued: state.messages.filter(
        (message) =>
          (message.status === "scheduled" || message.status === "sending") &&
          inMailbox(message.mailbox_id),
      ).length,
    },
    trend: stats.trend,
  };
}
