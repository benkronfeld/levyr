import "server-only";

import type { GmailMessageRef } from "@/lib/gmail/types";
import { findMessageByRfc822Id } from "@/lib/gmail/client";
import { findSentMessage, readSentMessageId } from "@/lib/gmail/sent";
import { isInvalidGrant } from "@/lib/gmail/errors";
import { classifySendError } from "@/lib/engine/retry";
import { TokenCipherError } from "@/lib/crypto/token-cipher";
import { markSentAndAdvance, runAfterSend } from "@/lib/engine/after-send";
import type { ClaimedMessage } from "@/lib/engine/types";
import { getMailboxAccess } from "@/lib/spike/access";
import { stopEnrollmentIfActive } from "@/lib/supabase/enrollments";
import {
  cancelRemainingMessages,
  clearAfterSendPending,
  failMessage,
  getAfterSendPendingMessages,
  getClaimedMessageById,
  getMessageById,
  getStuckSendingMessages,
  MAX_RECONCILE_ATTEMPTS,
  markMessageSent,
  recordReconcileAttempt,
  setMessageRfc822Id,
  type MessageRow,
} from "@/lib/supabase/messages";

/** Rows stuck in `sending` are reconciled after this many minutes. */
const STUCK_AFTER_MINUTES = 10;

export interface ReconcileResult {
  reconciled: number;
  failed: number;
  pending: number;
}

type RowOutcome = "reconciled" | "failed" | "pending";

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown error";
}

/**
 * An access or lookup error that cannot be fixed by retrying: a revoked token,
 * a changed encryption key, or a mailbox row that no longer exists. These count
 * toward the unconfirmed cap; transient errors leave the row for the next tick.
 */
function isPermanentReconcileError(error: unknown): boolean {
  if (error instanceof TokenCipherError || isInvalidGrant(error)) return true;
  return error instanceof Error && error.message === "mailbox_not_found";
}

function isTransientReconcileError(error: unknown): boolean {
  if (isPermanentReconcileError(error)) return false;
  // Reuse the send path's classification: a 403 rate limit is retryable even
  // though GmailApiError.retryable is set only for 429/5xx/network errors.
  const kind = classifySendError(error);
  return kind === "retryable" || kind === "ambiguous";
}

/**
 * A row whose RFC 822 Message-ID was not found in Gmail has not been proven
 * sent. Count the attempt; at the limit, fail it and stop the enrollment.
 * Never resend.
 */
async function markUnconfirmed(row: MessageRow): Promise<RowOutcome> {
  const attempts = await recordReconcileAttempt(row.id, true);
  if (attempts !== null && attempts >= MAX_RECONCILE_ATTEMPTS) {
    // Stop the sequence before marking the row terminal: if any write fails,
    // the row stays `sending` and the next tick retries the whole sequence
    // instead of leaving an active enrollment with no queued message.
    await cancelRemainingMessages(row.enrollment_id, "send_unconfirmed");
    // Only an active enrollment is stopped; a reply/bounce/completion keeps
    // its terminal status.
    await stopEnrollmentIfActive(row.enrollment_id);
    await failMessage(row.id, "send_unconfirmed");
    return "failed";
  }
  return "pending";
}

/**
 * Leaves a row for the next tick without counting an attempt, but stamps it so
 * the reconcile batch rotates instead of re-examining the same oldest rows.
 */
async function noteTransient(row: MessageRow): Promise<RowOutcome> {
  try {
    await recordReconcileAttempt(row.id, false);
  } catch (error) {
    console.error("tick reconcile rotation failed:", errorName(error));
  }
  return "pending";
}

/**
 * Reconciles one stuck row: search Gmail by the stored RFC 822 Message-ID.
 * Found → persist the real Gmail ids and run after-send; not found → increment
 * the counter; at the limit the send is declared unconfirmed. Gmail and token
 * errors leave the row untouched for the next tick.
 */
async function reconcileRow(row: MessageRow): Promise<RowOutcome> {
  if (row.mailbox_id === null || row.rfc822_message_id === null) {
    return markUnconfirmed(row);
  }

  let accessToken: string;
  try {
    const access = await getMailboxAccess(row.mailbox_id);
    accessToken = access.accessToken;
  } catch (error) {
    console.error("tick reconcile mailbox access failed:", errorName(error));
    // A revoked token or missing mailbox cannot be retried; count it so the
    // row cannot occupy a recovery slot forever. A transient failure leaves
    // the row untouched for the next tick.
    if (isTransientReconcileError(error)) return noteTransient(row);
    return markUnconfirmed(row);
  }

  let ref: GmailMessageRef | null;
  try {
    ref = await findMessageByRfc822Id(accessToken, row.rfc822_message_id);
    // Gmail replaces our id, so this search is what normally finds the email.
    if (ref === null && row.to_email && row.rendered_subject && row.claimed_at) {
      ref = await findSentMessage(accessToken, {
        to: row.to_email,
        subject: row.rendered_subject,
        around: new Date(row.claimed_at),
      });
    }
  } catch (error) {
    console.error("tick reconcile lookup failed:", errorName(error));
    // A network/429/5xx lookup error is transient; never treat a failed
    // lookup as proof the send did not happen.
    if (isTransientReconcileError(error)) return noteTransient(row);
    return markUnconfirmed(row);
  }

  if (ref === null) {
    return markUnconfirmed(row);
  }

  // The claim time is much closer to the real send than reconciliation time,
  // so next-step scheduling and the daily-cap date do not drift.
  const sentAt = row.claimed_at ?? new Date().toISOString();
  const renderedSubject = row.rendered_subject ?? "";
  const renderedBody = row.rendered_body ?? "";
  const renderedBodyText = row.rendered_body_text ?? "";

  let message: ClaimedMessage | null = null;
  try {
    message = await getClaimedMessageById(row.id);
  } catch (error) {
    // A read failure does not mean the context is gone; leave the row for the
    // next tick instead of marking it sent and skipping next-step scheduling.
    console.error("tick reconcile context failed:", errorName(error));
    return noteTransient(row);
  }

  if (message !== null) {
    try {
      const marked = await markSentAndAdvance(message, {
        gmailMessageId: ref.id,
        threadId: ref.threadId,
        sentAt,
        renderedSubject,
        renderedBody,
        renderedBodyText,
      });
      // Already resolved elsewhere; there is nothing left to do here.
      if (!marked) return "pending";
      const realId = await readSentMessageId(accessToken, ref.id);
      if (realId) {
        await setMessageRfc822Id(row.id, realId).catch((error) => {
          console.error("tick message id not stored:", errorName(error));
        });
      }
      return "reconciled";
    } catch (error) {
      console.error("tick reconcile persist failed:", errorName(error));
      return noteTransient(row);
    }
  }

  // The message was accepted by Gmail but its full context is gone. Record the
  // truth so it is never resent; after-send cannot run without that context.
  // Clear the pending flag so this unresolvable row cannot occupy a recovery
  // slot on every tick.
  try {
    const marked = await markMessageSent(row.id, {
      gmailMessageId: ref.id,
      threadId: ref.threadId,
      sentAt,
      renderedSubject,
      renderedBody,
      renderedBodyText,
    });
    if (!marked) return "pending";
    // Without context the next step cannot be scheduled; stop the enrollment
    // instead of leaving it active with no queued message.
    await stopEnrollmentIfActive(row.enrollment_id);
    await clearAfterSendPending(row.id);
    console.error("tick reconcile context missing; enrollment stopped");
    return "reconciled";
  } catch (error) {
    console.error("tick reconcile persist failed:", errorName(error));
    return noteTransient(row);
  }
}

/**
 * The tick's reconciliation for one row, on request. Null when the row is not
 * one the tick would reconcile: not `sending`, or claimed too recently.
 */
export async function reconcileStuckMessage(
  messageId: string,
): Promise<RowOutcome | null> {
  const row = await getMessageById(messageId);
  if (row === null || row.status !== "sending" || row.claimed_at === null) {
    return null;
  }
  const age = Date.now() - Date.parse(row.claimed_at);
  if (!(age >= STUCK_AFTER_MINUTES * 60_000)) return null;
  return reconcileRow(row);
}

/**
 * Reconciles a bounded batch of messages stuck in `sending` past the cutoff.
 * Runs before every claim in the tick. Always leaves a row `sending` unless it
 * can prove the send succeeded or exhausts the unconfirmed attempts.
 */
export async function reconcileStuckMessages(
  limit = 5,
): Promise<ReconcileResult> {
  const rows = await getStuckSendingMessages(STUCK_AFTER_MINUTES, limit);
  const result: ReconcileResult = {
    reconciled: 0,
    failed: 0,
    pending: 0,
  };

  for (const row of rows) {
    try {
      const outcome = await reconcileRow(row);
      result[outcome] += 1;
    } catch (error) {
      console.error("tick reconcile row failed:", errorName(error));
      result.pending += 1;
    }
  }

  return result;
}

export interface ResumeAfterSendResult {
  resumed: number;
  pending: number;
}

/**
 * Re-runs after-send for messages whose send was persisted but whose next-step
 * scheduling or completion did not finish. `createNextMessage` is idempotent
 * per (enrollment, step), so a repeated resume cannot duplicate a follow-up.
 */
export async function resumePendingAfterSend(
  limit = 5,
): Promise<ResumeAfterSendResult> {
  const rows = await getAfterSendPendingMessages(limit);
  const result: ResumeAfterSendResult = { resumed: 0, pending: 0 };

  for (const row of rows) {
    // Rotate: stamp the visit so the same failing rows cannot starve others.
    // Best effort; a stamp failure must not skip the resume itself.
    await recordReconcileAttempt(row.id, false).catch((error) => {
      console.error("tick after-send rotation failed:", errorName(error));
    });

    try {
      // By id: an overlapping tick's live send may be replacing the
      // Message-ID, and a miss here stops the enrollment.
      const message = await getClaimedMessageById(row.id);
      if (message === null) {
        // Nothing can rebuild the context; stop the enrollment so it is not
        // left active with no queued message, then clear the slot flag.
        await stopEnrollmentIfActive(row.enrollment_id);
        await clearAfterSendPending(row.id).catch((error) => {
          console.error("tick after-send clear failed:", errorName(error));
        });
        result.pending += 1;
        continue;
      }
      await runAfterSend(message, row.sent_at ?? new Date().toISOString());
      result.resumed += 1;
    } catch (error) {
      console.error("tick after-send resume failed:", errorName(error));
      result.pending += 1;
    }
  }

  return result;
}
