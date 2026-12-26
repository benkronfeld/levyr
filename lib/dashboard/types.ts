/** Shapes of the Dashboard stats (spec §1.5, Dashboard). Client-safe. */

export type DashboardView = "week" | "month" | "year";

/** One bar group of the trend chart. */
export interface TrendBucket {
  /** First civil day of the bucket, `YYYY-MM-DD`, in the Settings timezone. */
  start: string;
  /** Emails sent in the bucket. */
  sent: number;
  /** Of the messages sent in the bucket, those with an open event. */
  opened: number;
  /**
   * Enrollments that have replied (at any time), each counted once, in the
   * bucket of its latest email in the window.
   */
  replied: number;
}

export interface DashboardData {
  view: DashboardView;
  /** The mailbox filter applied, or null for every mailbox. */
  mailboxId: string | null;
  mailboxes: { id: string; address: string }[];
  /** The Settings timezone. */
  timeZone: string;
  /**
   * The rolling window ending today: the past 7 days, 30 days, or 12 months
   * (this month and the 11 before it).
   */
  period: {
    /** `leads.created_at` in the period. Never filtered by mailbox. */
    contactsAdded: number;
    sent: number;
    /** Of the messages sent in the period, those with an open event. */
    opened: number;
    /** Of the enrollments emailed in the period, those with a reply event. */
    replied: number;
    /** `opened / sent`; null when nothing was sent. */
    openRate: number | null;
    /** `replied / emailed enrollments`; null when nothing was sent. */
    replyRate: number | null;
  };
  /** Values as of now, whatever the period. */
  current: {
    activeSequences: number;
    sentToday: number;
    /** `scheduled` plus `sending` messages. */
    queued: number;
  };
  /**
   * The same window as `period`, oldest first: 7 days, 30 days, or 12 months.
   */
  trend: TrendBucket[];
}

export interface LoadDashboardInput {
  view: DashboardView;
  mailboxId: string | null;
  now?: Date;
}
