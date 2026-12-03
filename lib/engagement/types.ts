/**
 * Client-safe shapes for the M6 Engagement table.
 */

/** One `events` row reduced to what the aggregator needs. */
export interface EngagementEventInput {
  enrollmentId: string;
  type: "open" | "reply";
  /** ISO timestamp. */
  occurredAt: string;
  probableProxy: boolean;
  sequenceId: string;
  sequenceName: string;
  /** Null once the lead has been deleted. */
  name: string | null;
  email: string;
}

/** One contact × sequence row in the Engagement table. */
export interface EngagementRow {
  enrollmentId: string;
  sequenceId: string;
  sequenceName: string;
  name: string | null;
  email: string;
  opens: number;
  /** Opens flagged as likely automated (Google/Apple proxies). */
  proxyOpens: number;
  replied: boolean;
  /** ISO timestamp of the newest open or reply. */
  lastActivityAt: string;
}

/** A contact enrolled in one sequence, before their events are attached. */
export interface SequenceContactInput {
  enrollmentId: string;
  /** Null once the lead row is gone. */
  name: string | null;
  /** Lead email, falling back to the message recipient. */
  email: string;
}

/** One row of the sequence Engagement tab. */
export interface SequenceContactRow {
  enrollmentId: string;
  name: string | null;
  email: string;
  /** `replied` wins over `opened`; `none` means no open and no reply. */
  status: "replied" | "opened" | "none";
  opens: number;
  proxyOpens: number;
  /** ISO of the newest open or reply; null when the contact never engaged. */
  lastActivityAt: string | null;
}

/** One outbound message an enrollment has, as the Engagement tab shows it. */
export type EngagementMessageStatus =
  | "scheduled"
  | "sending"
  | "sent"
  | "failed"
  | "cancelled"
  /** A later step with no message row yet (the previous step has not sent). */
  | "upcoming";

export interface EngagementMessage {
  id: string;
  /** Step position: 0 is the opener, then the follow-ups. */
  position: number;
  /** "Opener" or "Follow-up N". */
  label: string;
  status: EngagementMessageStatus;
  /** Empty when the step has no subject at all. */
  subject: string;
  html: string | null;
  text: string | null;
  /** When the tick may send it (scheduled and sending rows). */
  scheduledAt: string | null;
  sentAt: string | null;
}
