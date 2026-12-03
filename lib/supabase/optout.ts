import "server-only";

import { emailDomain } from "@/lib/email/domain";
import type { EnrollmentStatus } from "@/lib/leads/status";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { cancelRemainingMessages } from "@/lib/supabase/messages";
import { setEnrollmentStatus } from "@/lib/supabase/enrollments";
import { insertEvent } from "@/lib/supabase/poll";
import { addSuppression, isSuppressed } from "@/lib/supabase/suppression";

/**
 * Opt-out repository for the public `/u/<token>` page.
 *
 * The token is the credential: it is the same 24-byte random hex string the
 * open pixel uses, resolved to at most one sent message. Nothing here is
 * owner-gated, so these helpers deliberately return no more than the page
 * needs (recipient address and the enrollment it belongs to) and never expose
 * templates, other recipients, or rendered content.
 */

export interface OptOutTarget {
  /** The token that was clicked; the event's dedupe key. */
  token: string;
  /**
   * Null when the sequence was deleted and only the archived token remains:
   * the recipient is still suppressed, but there is no enrollment to stop.
   */
  messageId: string | null;
  enrollmentId: string | null;
  sequenceId: string | null;
  /** Enrollment status, or null when the message has no enrollment. */
  enrollmentStatus: EnrollmentStatus | null;
  /** The address the message went to; the one that gets suppressed. */
  email: string;
  /** True when the address or its domain is already on the suppression list. */
  alreadySuppressed: boolean;
}

interface OptOutMessageRecord {
  id: string;
  enrollment_id: string | null;
  to_email: string | null;
  sent_at: string | null;
  status: string;
  enrollments:
    | { status: EnrollmentStatus; sequence_id: string }
    | { status: EnrollmentStatus; sequence_id: string }[]
    | null;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

function oneEmbedded<T>(value: T | T[] | null): T | null {
  if (value === null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * Resolves an opt-out token to the message it belongs to. Only sent messages
 * are eligible: a scheduled row's token has never been delivered, so there is
 * nothing the recipient could have clicked. A token whose message row is gone
 * (its sequence was deleted) falls back to the address archived at delete
 * time, so the link in delivered mail keeps working. Unknown, unsent, and
 * malformed tokens all return null and are indistinguishable to the caller.
 */
export async function getOptOutTarget(
  token: string,
): Promise<OptOutTarget | null> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select(
      "id,enrollment_id,to_email,sent_at,status,enrollments(status,sequence_id)",
    )
    .eq("tracking_token", token)
    .maybeSingle();

  if (error) throw repositoryError("getOptOutTarget", error.message);
  if (data === null) return getArchivedOptOutTarget(token);

  const record = data as unknown as OptOutMessageRecord;
  // A `sending` row may already have been accepted by Gmail (the outcome is
  // being reconciled); its token is in that email, so let the link work during
  // the reconciliation window. Scheduled rows have never been rendered.
  if (record.sent_at === null && record.status !== "sending") return null;

  const email = (record.to_email ?? "").trim();
  if (email === "") return null;

  const enrollment = oneEmbedded(record.enrollments);

  return {
    token,
    messageId: record.id,
    enrollmentId: record.enrollment_id,
    sequenceId: enrollment?.sequence_id ?? null,
    enrollmentStatus: enrollment?.status ?? null,
    email,
    alreadySuppressed: await isSuppressed(email, emailDomain(email)),
  };
}

/** The recipient archived by `delete_sequence()` when its messages went away. */
async function getArchivedOptOutTarget(
  token: string,
): Promise<OptOutTarget | null> {
  const { data, error } = await supabaseAdmin()
    .from("optout_tokens")
    .select("email")
    .eq("tracking_token", token)
    .maybeSingle();

  if (error) throw repositoryError("getArchivedOptOutTarget", error.message);
  if (data === null) return null;

  const email = ((data as { email: string | null }).email ?? "").trim();
  if (email === "") return null;

  return {
    token,
    messageId: null,
    enrollmentId: null,
    sequenceId: null,
    enrollmentStatus: null,
    email,
    alreadySuppressed: await isSuppressed(email, emailDomain(email)),
  };
}

/** A terminal status an explicit opt-out must not relabel. */
function optOutKeepsStatus(status: EnrollmentStatus): boolean {
  return (
    status === "stopped" ||
    status === "completed" ||
    status === "replied" ||
    status === "bounced"
  );
}

export interface ApplyOptOutResult {
  /** True when this call inserted the `unsubscribe` event for the first time. */
  eventInserted: boolean;
  /** True when the enrollment was moved to `stopped`. */
  stopped: boolean;
  /** Scheduled messages cancelled by this call. */
  cancelled: number;
}

/**
 * Applies an explicit opt-out idempotently: add the recipient to suppression,
 * record one `unsubscribe` event per message, stop the enrollment unless it is
 * already terminal, and cancel its remaining scheduled steps.
 *
 * Every step is safe to repeat. The event is deduplicated through the unique
 * `events(source_message_id)` index using an `optout:` prefix, which no Gmail
 * message id can collide with.
 */
export async function applyOptOut(
  target: OptOutTarget,
): Promise<ApplyOptOutResult> {
  await addSuppression({ email: target.email, reason: "unsubscribe" });

  const eventInserted = await insertEvent({
    type: "unsubscribe",
    messageId: target.messageId,
    enrollmentId: target.enrollmentId,
    // A live message keys by its id; an archived token keys by the token, so
    // repeating the click cannot insert a second event either way.
    sourceMessageId:
      target.messageId === null
        ? `optout:token:${target.token}`
        : `optout:${target.messageId}`,
  });

  if (target.enrollmentId === null || target.enrollmentStatus === null) {
    return { eventInserted, stopped: false, cancelled: 0 };
  }

  if (optOutKeepsStatus(target.enrollmentStatus)) {
    // Already terminal. A previous attempt may have written the status and
    // then failed before cancelling its remaining steps, so cancel again:
    // `cancelRemainingMessages` is idempotent.
    const cancelled = await cancelRemainingMessages(
      target.enrollmentId,
      "unsubscribed",
    );
    return { eventInserted, stopped: false, cancelled };
  }

  await setEnrollmentStatus(
    target.enrollmentId,
    "stopped",
    target.sequenceId ?? undefined,
  );
  const cancelled = await cancelRemainingMessages(
    target.enrollmentId,
    "unsubscribed",
  );

  return { eventInserted, stopped: true, cancelled };
}
