/**
 * Pure dashboard aggregation. Client-safe.
 *
 * Opened and replied describe the emails sent in the window, whenever the open or
 * reply happened, as `lib/sequences/metrics.ts` does: opens are counted over
 * sent messages, replies over emailed enrollments.
 */

import {
  bucketStartOf,
  civilDate,
  type DashboardPeriod,
} from "@/lib/dashboard/period";
import type { DashboardData, DashboardView } from "@/lib/dashboard/types";

export interface SentMessage {
  id: string;
  enrollmentId: string;
  /** ISO timestamp of `messages.sent_at`. */
  sentAt: string;
}

export interface ComputeStatsInput {
  view: DashboardView;
  timeZone: string;
  period: DashboardPeriod;
  /** Sent since `period.since`, already filtered by mailbox. */
  messages: readonly SentMessage[];
  openMessageIds: ReadonlySet<string>;
  replyEnrollmentIds: ReadonlySet<string>;
}

export interface DashboardStats {
  period: Omit<DashboardData["period"], "contactsAdded">;
  sentToday: number;
  trend: DashboardData["trend"];
}

export function computeDashboardStats(
  input: ComputeStatsInput,
): DashboardStats {
  const { view, timeZone, period } = input;
  const buckets = new Map(
    period.bucketStarts.map((start) => [
      start,
      new Set<string>(),
    ]),
  );
  const todayIds = new Set<string>();
  const messageIds = new Set<string>();
  // Each enrollment's latest email in the window.
  const lastSent = new Map<string, { at: number; bucket: string }>();

  for (const message of input.messages) {
    const sentAt = new Date(message.sentAt);
    // Sets, because a row can repeat across pages while sends are landing.
    if (civilDate(sentAt, timeZone) === period.today) todayIds.add(message.id);
    const start = bucketStartOf(view, sentAt, timeZone);
    const bucket = buckets.get(start);
    if (bucket === undefined) continue;
    bucket.add(message.id);
    messageIds.add(message.id);
    const last = lastSent.get(message.enrollmentId);
    if (last === undefined || sentAt.getTime() > last.at) {
      lastSent.set(message.enrollmentId, {
        at: sentAt.getTime(),
        bucket: start,
      });
    }
  }

  const repliedIn = new Map<string, number>();
  for (const [enrollmentId, { bucket }] of lastSent) {
    if (!input.replyEnrollmentIds.has(enrollmentId)) continue;
    repliedIn.set(bucket, (repliedIn.get(bucket) ?? 0) + 1);
  }

  const trend = period.bucketStarts.map((start) => {
    const ids = [...(buckets.get(start) ?? [])];
    return {
      start,
      sent: ids.length,
      opened: ids.filter((id) => input.openMessageIds.has(id)).length,
      replied: repliedIn.get(start) ?? 0,
    };
  });

  const sent = messageIds.size;
  const emailed = lastSent.size;
  const opened = trend.reduce((sum, bucket) => sum + bucket.opened, 0);
  const replied = trend.reduce((sum, bucket) => sum + bucket.replied, 0);

  return {
    period: {
      sent,
      opened,
      replied,
      openRate: sent === 0 ? null : opened / sent,
      replyRate: emailed === 0 ? null : replied / emailed,
    },
    sentToday: todayIds.size,
    trend,
  };
}
