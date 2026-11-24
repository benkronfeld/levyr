/**
 * Sequence shapes shared by the wizard, route handlers, and repositories.
 * Client-safe: no server-only imports.
 */

/** `public.sequence_status`. */
export type SequenceStatus = "draft" | "active" | "completed";

/** The derived "Current state" column on the all-sequences table. */
export type CurrentStateKind =
  | "not_started"
  | "next_follow_up"
  | "finished"
  | "paused"
  | "stalled";

export interface CurrentState {
  kind: CurrentStateKind;
  /** Whole days until the next scheduled send; only on `next_follow_up`. */
  days?: number;
  /** Earliest future `scheduled_at`; only on `next_follow_up`. */
  next_send_at?: string;
}

/** A `public.sequences` row with the M5 audience columns. */
export interface SequenceRow {
  id: string;
  name: string;
  status: SequenceStatus;
  mailbox_id: string | null;
  /** ISO weekdays (1 = Monday). */
  window_days: number[];
  /** "HH:MM:SS" from Postgres `time`. */
  window_start: string;
  /** "HH:MM:SS" from Postgres `time`; end-exclusive. */
  window_end: string;
  timezone: string;
  /** When true, sends append the unsubscribe footer linking to `/u/<token>`. */
  include_optout: boolean;
  audience_list_ids: string[];
  audience_lead_ids: string[];
  launched_at: string | null;
  paused_at: string | null;
  created_at: string | null;
}

/** A `public.sequence_steps` row. */
export interface SequenceStepRow {
  id: string;
  sequence_id: string;
  position: number;
  template_id: string | null;
  subject_override: string | null;
  body_override: string | null;
  days_after_previous: number;
}

/** A step plus the display name of its template, when it has one. */
export interface SequenceStepSummary extends SequenceStepRow {
  template_name: string | null;
}

/** One audience list of a sequence, with the name resolved by the server. */
export interface SequenceAudienceList {
  id: string;
  name: string | null;
}

/**
 * Performance numbers for one sequence.
 *
 * `sent` counts distinct sent message ids; `opened` counts those sent messages
 * with at least one open event (proxy opens included). Rates are fractions
 * (0..1) and are null when their denominator is zero.
 */
export interface SequenceMetrics {
  /** Messages currently `status = 'scheduled'`. */
  scheduled: number;
  /** Distinct sent messages. */
  sent: number;
  /** Sent messages that have at least one open event. */
  opened: number;
  open_rate: number | null;
  /** Distinct enrollments with at least one sent message. */
  sent_enrollments: number;
  /** Distinct reply-event enrollments that also have a sent message. */
  replied_enrollments: number;
  reply_rate: number | null;
}

/** One sequence step's send progress: how many of its emails are sent. */
export interface SequenceProgressionStep {
  position: number;
  /** Messages sent for this step. */
  sent: number;
  /** Messages created for this step (sent plus currently scheduled). */
  total: number;
}

/** How far a sequence has moved through its sections. */
export interface SequenceProgression {
  /** One entry per sequence_steps position, ordered by position. */
  steps: SequenceProgressionStep[];
  /** Sum of every step's sent messages. */
  sent_messages: number;
  /** Sum of every step's created messages (sent plus scheduled). */
  total_messages: number;
  /** True when every created message in the sequence has been sent. */
  complete: boolean;
}

/** One row on the all-sequences table. */
export interface SequenceListRow extends SequenceRow {
  metrics: SequenceMetrics;
  current_state: CurrentState;
  progression: SequenceProgression;
}

/** The detail page payload. */
export interface SequenceDetail {
  sequence: SequenceRow;
  steps: SequenceStepSummary[];
  metrics: SequenceMetrics;
  current_state: CurrentState;
  active_enrollments: number;
  total_enrollments: number;
}

/** A lead loaded from the wizard's selected lists. */
export interface AudienceLead {
  id: string;
  full_name: string;
  /** Null for a contact with no known email; such a lead is never enrollable. */
  email: string | null;
  company: string | null;
  job_title: string | null;
  /** Every selected list the lead belongs to, deduped. */
  list_ids: string[];
}

/** How the wizard classifies one selected lead. */
export type AudienceBucket = "included" | "warned" | "blocked" | "suppressed";

export type AudienceReason =
  | "included"
  | "emailed_recently"
  | "active_enrollment"
  | "no_email"
  | "suppressed_email"
  | "suppressed_domain";

export interface AudienceEntry {
  lead: AudienceLead;
  bucket: AudienceBucket;
  reason: AudienceReason;
}

/**
 * Signals needed to classify an audience. Set values are lowercased so email
 * and domain membership checks are exact and case-insensitive.
 */
export interface AudienceSignals {
  suppressedEmails: ReadonlySet<string>;
  suppressedDomains: ReadonlySet<string>;
  activeEnrollmentLeadIds: ReadonlySet<string>;
  /** Latest sent `sent_at` per lead, only rows inside the warning window. */
  lastSentAtByLeadId: ReadonlyMap<string, string>;
  /** Days used by the "emailed recently" warning (default 30). */
  warningDays?: number;
}

/** The classified audience returned to the wizard. */
export interface AudienceClassification {
  entries: AudienceEntry[];
  buckets: Record<AudienceBucket, AudienceEntry[]>;
  counts: Record<AudienceBucket, number>;
}

/** One rendered preview email for a selected lead and step. */
export interface PreviewEmail {
  lead_id: string;
  lead_full_name: string;
  lead_email: string;
  step_position: number;
  /** Rendered subject; empty when rendering failed. */
  subject: string;
  /** Rendered HTML; empty when rendering failed. */
  html: string;
  /** Rendered plain text; empty when rendering failed. */
  text: string;
  unresolved: import("@/lib/templates/types").UnresolvedAttribute[];
  /** `RenderError.code` (or another marker) when the step could not render. */
  error: string | null;
  /** True when this lead/step has its own saved subject or body override. */
  overridden: boolean;
  /**
   * True when the step supplies its own subject (template or step override).
   * False means the rendered subject is inherited from the previous email, and
   * an unchanged subject must not be saved as an override (it would start a
   * new thread instead of replying).
   */
  has_subject_source: boolean;
}

/** One per-recipient override row (`public.sequence_step_overrides`). */
export interface SequenceStepOverrideRow {
  sequence_id: string;
  step_position: number;
  lead_id: string;
  subject: string | null;
  body: string | null;
  updated_at: string;
}

/** Display metadata for one step in the preview stage. */
export interface PreviewStep {
  position: number;
  /** "Opener" for position 0, otherwise "Follow-up N". */
  label: string;
  template_name: string | null;
  days_after_previous: number;
  /** True when the step carries a custom subject/body override. */
  custom: boolean;
}

/** The preview API payload. */
export interface SequencePreview {
  steps: PreviewStep[];
  emails: PreviewEmail[];
  /** True when any cap dropped leads, steps, or renders. */
  truncated: boolean;
  truncation: { leads: boolean; steps: boolean; renders: boolean };
}

/** What `launch_sequence()` returns (snake_case, matching the RPC). */
export interface LaunchResult {
  enrolled_lead_ids: string[];
  blocked_lead_ids: string[];
  messages_created: number;
}

/** Alias used by the repository's RPC result. */
export type LaunchRpcResult = LaunchResult;
