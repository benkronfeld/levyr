/** Shared shapes of the reliability layer (M17). Client-safe. */

export type JobName = "tick" | "poll";

export interface CronRun {
  id: string;
  job: JobName;
  startedAt: string;
  finishedAt: string | null;
  outcome: "ok" | "error" | null;
  counters: Record<string, number>;
  errorCode: string | null;
}

/** `warning` and `alert` mean the last successful run is too old. */
export type JobState = "ok" | "warning" | "alert" | "never";

export interface JobStatus {
  job: JobName;
  state: JobState;
  lastSuccess: CronRun | null;
  lastFailure: CronRun | null;
}

export type ErrorScope =
  | "tick"
  | "poll"
  | "send"
  | "preflight"
  | "reconcile"
  | "mailbox"
  | "pixel"
  | "inbox"
  | "api"
  | "invariant"
  | "job"
  | "alert"
  | "healthcheck";

export interface AppError {
  id: string;
  dedupeKey: string;
  scope: ErrorScope;
  code: string;
  message: string;
  context: Record<string, string | number>;
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
  resolvedAt: string | null;
  acknowledgedAt: string | null;
  alertedAt: string | null;
}

export type InvariantCode =
  | "active_after_reply"
  | "active_after_bounce"
  | "scheduled_to_bounced"
  | "duplicate_send"
  | "overdue"
  | "no_next_message"
  | "stuck_sending"
  | "stuck_after_send";

/** One broken safety rule, about one record. */
export interface Finding {
  code: InvariantCode;
  /** A message or enrollment id. */
  recordId: string;
  title: string;
  href: string;
}

export type RecoveryActionName =
  | "reconcile_message"
  | "requeue_message"
  | "reactivate_enrollment"
  | "rerun_poll";

export type QueueRecordKind =
  | "overdue"
  | "stuck_sending"
  | "after_send_pending"
  | "failed"
  | "stopped";

/** A record the Health page lists, with what may be done about it. */
export interface QueueRecord {
  kind: QueueRecordKind;
  /** The message id, or the enrollment id for `stopped`. */
  id: string;
  contact: string;
  sequence: string;
  since: string | null;
  reason: string | null;
  href: string;
  action: Exclude<RecoveryActionName, "rerun_poll"> | null;
}

export interface MailboxHealth {
  id: string;
  address: string;
  status: "active" | "paused" | "disconnected";
  tokenAgeDays: number | null;
  lastSentAt: string | null;
  nextSendNotBefore: string | null;
}

export interface HealthReport {
  generatedAt: string;
  timeZone: string;
  jobs: JobStatus[];
  queue: {
    dueNow: number;
    overdue: number;
    stuckSending: number;
    afterSendPending: number;
    failed: number;
    stopped: number;
    /** At most 50 rows of each kind. */
    records: QueueRecord[];
  };
  /** Unresolved only, newest first. */
  errors: AppError[];
  findings: Finding[];
  mailboxes: MailboxHealth[];
}
