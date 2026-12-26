import "server-only";

import { describeQueueState } from "@/lib/sequences/queue";
import { listUnresolvedErrors } from "@/lib/supabase/app-errors";
import { getLatestRun } from "@/lib/supabase/cron-runs";
import {
  loadFailedMessages,
  loadHealthData,
  loadStoppedEnrollments,
  type EndedRecord,
  type HealthData,
  type HealthMessage,
} from "@/lib/supabase/health";
import { listMailboxes } from "@/lib/supabase/mailboxes";

import { findInvariants } from "./invariants";
import { jobStatus } from "./status";
import type {
  Finding,
  HealthReport,
  JobName,
  JobStatus,
  QueueRecord,
  QueueRecordKind,
} from "./types";

const RECORD_LIMIT = 50;
const DAY_MS = 86_400_000;

async function loadJob(job: JobName, now: Date): Promise<JobStatus> {
  const [success, failure] = await Promise.all([
    getLatestRun(job, "ok"),
    getLatestRun(job, "error"),
  ]);
  return jobStatus(job, success, failure, now);
}

function dueNow(data: HealthData): number {
  const now = data.now.getTime();
  const enrollments = new Set(data.enrollments.map((row) => row.id));
  const running = new Set(
    data.sequences
      .filter((row) => row.status === "active" && !row.paused)
      .map((row) => row.id),
  );
  return data.messages.filter(
    (row) =>
      row.status === "scheduled" &&
      enrollments.has(row.enrollmentId) &&
      running.has(row.sequenceId) &&
      Date.parse(row.scheduledAt) <= now &&
      (row.nextAttemptAt === null || Date.parse(row.nextAttemptAt) <= now),
  ).length;
}

const href = (sequenceId: string) => `/sequences/${sequenceId}/engagement`;

function queued(
  kind: QueueRecordKind,
  message: HealthMessage,
  since: string | null,
): QueueRecord {
  return {
    kind,
    id: message.id,
    contact: message.contact,
    sequence: message.sequence,
    since,
    reason: null,
    href: href(message.sequenceId),
    action: kind === "stuck_sending" ? "reconcile_message" : null,
  };
}

/** The stored error code as the sentence the queue already uses for it. */
function failureReason(error: string | null, now: Date): string {
  return describeQueueState(
    {
      status: "failed",
      error,
      claimedAt: null,
      scheduledAt: now.toISOString(),
      nextAttemptAt: null,
      enrollmentStatus: "stopped",
      hasLead: true,
      leadEmail: null,
      sequenceStatus: "active",
      sequencePaused: false,
      mailbox: null,
      timezone: "UTC",
      windowDays: [],
      windowStart: "00:00",
      windowEnd: "00:00",
    },
    now,
  ).reason;
}

function ended(
  kind: "failed" | "stopped",
  row: EndedRecord,
  reason: string | null,
): QueueRecord {
  return {
    kind,
    id: row.id,
    contact: row.contact,
    sequence: row.sequence,
    since: row.since,
    reason,
    href: href(row.sequenceId),
    action: kind === "failed" ? "requeue_message" : "reactivate_enrollment",
  };
}

/** Everything the Health page and banner show. Server only; reads only. */
export async function loadHealthReport(
  now: Date = new Date(),
): Promise<HealthReport> {
  const [data, jobs, errors, mailboxes, failed, stopped] = await Promise.all([
    loadHealthData(now),
    Promise.all([loadJob("tick", now), loadJob("poll", now)]),
    listUnresolvedErrors(),
    listMailboxes(),
    loadFailedMessages(RECORD_LIMIT),
    loadStoppedEnrollments(RECORD_LIMIT),
  ]);

  const findings: Finding[] = findInvariants(data);
  const flagged = (code: Finding["code"]) =>
    new Set(
      findings
        .filter((found) => found.code === code)
        .map((found) => found.recordId),
    );
  const overdue = flagged("overdue");
  const stuck = flagged("stuck_sending");
  const pending = data.messages.filter(
    (row) => row.status === "sent" && row.afterSendPending,
  );

  const records: QueueRecord[] = [
    ...data.messages
      .filter((row) => overdue.has(row.id))
      .slice(0, RECORD_LIMIT)
      .map((row) => queued("overdue", row, row.scheduledAt)),
    ...data.messages
      .filter((row) => stuck.has(row.id))
      .slice(0, RECORD_LIMIT)
      .map((row) => queued("stuck_sending", row, row.claimedAt)),
    ...pending
      .slice(0, RECORD_LIMIT)
      .map((row) => queued("after_send_pending", row, row.sentAt)),
    ...failed.records.map((row) =>
      ended("failed", row, failureReason(row.error, now)),
    ),
    ...stopped.records.map((row) => ended("stopped", row, null)),
  ];

  const lastSent = new Map(
    data.mailboxes.map((row) => [row.id, row.lastSentAt]),
  );

  return {
    generatedAt: now.toISOString(),
    timeZone: data.timeZone,
    jobs,
    queue: {
      dueNow: dueNow(data),
      overdue: overdue.size,
      stuckSending: stuck.size,
      afterSendPending: pending.length,
      failed: failed.total,
      stopped: stopped.total,
      records,
    },
    errors,
    findings,
    mailboxes: mailboxes.map((mailbox) => ({
      id: mailbox.id,
      address: mailbox.address,
      status: mailbox.status,
      tokenAgeDays: mailbox.token_issued_at
        ? Math.floor(
            (now.getTime() - Date.parse(mailbox.token_issued_at)) / DAY_MS,
          )
        : null,
      lastSentAt: lastSent.get(mailbox.id) ?? null,
      nextSendNotBefore: mailbox.next_send_not_before,
    })),
  };
}
