/**
 * Pure poll types shared by the matcher, the decision matrix, and the
 * server-only application layer.
 *
 * Client-safe: no server-only imports. The shapes are defined here rather than
 * imported from `lib/supabase/messages.ts` so this module never drags a
 * `server-only` graph into a pure test.
 */

import type { ClassifiedKind } from "@/lib/gmail/types";
import type { EnrollmentStatus } from "@/lib/leads/status";

/** One sent sequence message plus the enrollment/lead context the poll needs. */
export interface EnrollmentCandidate {
  messageId: string;
  enrollmentId: string;
  sequenceId: string;
  threadId: string | null;
  rfc822MessageId: string | null;
  renderedSubject: string | null;
  /** ISO timestamp. */
  sentAt: string;
  enrollmentStatus: EnrollmentStatus;
  leadEmail: string;
  leadName: string;
}

/** The outcome of classifying one inspected message for an enrollment. */
export interface PollAction {
  event: "reply" | "bounce" | "unsubscribe" | null;
  enrollment: "replied" | "bounced" | "stopped" | null;
  suppress: { email: string; reason: "unsubscribe" | "bounce" } | null;
  cancelRemaining: boolean;
}

/** Everything the enrollment matcher reads from one classified message. */
export interface MatchEnrollmentInput {
  kind: ClassifiedKind;
  senderEmail: string | null;
  threadId: string | null;
  headers: Record<string, string>;
  snippet: string;
  subject: string;
}
