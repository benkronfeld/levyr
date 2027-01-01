/** Shapes of the unsent-message queue (spec §1.5, Queue). Client-safe. */

/** The unsent message statuses the Queue lists; `cancelled` rows never send. */
export type QueueStatus = "scheduled" | "sending" | "failed";

export type QueueState =
  /** Not yet due. */
  | "upcoming"
  /** Eligible now; waiting for the next tick. */
  | "due"
  /** Due, but waiting on a limit, a window, a gap or a retry. */
  | "held"
  /** Cannot send as things stand. */
  | "blocked"
  | "sending"
  | "failed";

export interface QueueRow {
  /** The `messages` row id. */
  id: string;
  enrollmentId: string;
  leadName: string | null;
  email: string | null;
  sequenceId: string;
  sequenceName: string;
  /** Zero-based `sequence_steps.position`; 0 is the opener. */
  stepPosition: number;
  mailboxAddress: string | null;
  /** ISO timestamp of `messages.scheduled_at`. */
  dueAt: string;
  status: QueueStatus;
  state: QueueState;
  /** Plain sentence saying why the row has not been sent. */
  reason: string;
}

export interface QueueData {
  /** Scheduled and sending by due time, then failed. */
  rows: QueueRow[];
  /** The Settings timezone, for displaying due times. */
  timeZone: string;
}
