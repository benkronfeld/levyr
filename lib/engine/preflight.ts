import "server-only";

import type { GmailMessageMeta } from "@/lib/gmail/types";
import { classifyMessage } from "@/lib/gmail/classify";
import { isInvalidGrant } from "@/lib/gmail/errors";
import { getThreadMetadata } from "@/lib/gmail/client";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  getEnrollment,
  setEnrollmentStatus,
} from "@/lib/supabase/enrollments";
import {
  cancelRemainingMessages,
  failMessage,
  getLatestSentMessage,
} from "@/lib/supabase/messages";
import { addSuppression, isSuppressed } from "@/lib/supabase/suppression";
import { setMailboxStatus } from "@/lib/supabase/mailboxes";
import { getSequenceRuntimeState } from "@/lib/supabase/sequences";
import type { ClaimedMessage } from "@/lib/engine/types";

export type PreflightAction = "cancel" | "bounce" | "stop" | "requeue";

export type PreflightResult =
  | { ok: true }
  | { ok: false; action: PreflightAction; reason: string };

/**
 * Cancels the claimed row itself. The messages repository only cancels
 * `scheduled` rows (`cancelRemainingMessages`), and this row is `sending`, so
 * it is updated directly. Uses the service-role client like every engine write.
 */
async function cancelClaimedMessage(
  messageId: string,
  reason: string,
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("messages")
    .update({
      status: "cancelled",
      error: reason,
      claimed_at: null,
      next_attempt_at: null,
    })
    .eq("id", messageId);

  if (error) {
    throw new Error(`cancelClaimedMessage failed: ${error.message}`);
  }
}

/** Lowercased domain of an address, or null when there isn't a usable one. */
function domainOf(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at === -1) return null;
  const domain = email.slice(at + 1).trim().toLowerCase();
  return domain === "" ? null : domain;
}

/** The task's basic recipient shape rule: non-empty, has `@`, no whitespace. */
function hasValidRecipientShape(email: string): boolean {
  return email.length > 0 && email.includes("@") && !/\s/.test(email);
}

/** Best-effort mailbox pause; never hides the original failure. */
async function pauseMailbox(id: string): Promise<void> {
  try {
    await setMailboxStatus(id, "paused");
  } catch (error) {
    console.error(
      "tick preflight pause mailbox failed:",
      error instanceof Error ? error.name : "unknown error",
    );
  }
}

async function cancelAndSetStatus(
  message: ClaimedMessage,
  status: "replied" | "bounced" | "stopped",
  reason: string,
): Promise<void> {
  await cancelClaimedMessage(message.messageId, reason);
  await cancelRemainingMessages(message.enrollmentId, reason);
  await setEnrollmentStatus(message.enrollmentId, status);
}

/**
 * Live checks immediately before a send. Side effects are applied here: the
 * claimed row is cancelled, remaining steps are cancelled, and the enrollment
 * (and suppression) are updated to match the signal.
 *
 * A Gmail thread read failure is non-fatal so a transient API problem does not
 * block a send; an invalid grant is fatal and pauses the mailbox before being
 * rethrown for the caller to requeue the claim.
 */
export async function runPreflight(
  message: ClaimedMessage,
  accessToken: string,
): Promise<PreflightResult> {
  // 1. The enrollment must still be active.
  const enrollment = await getEnrollment(message.enrollmentId);
  if (enrollment === null || enrollment.status !== "active") {
    const reason = "enrollment_not_active";
    await cancelClaimedMessage(message.messageId, reason);
    await cancelRemainingMessages(message.enrollmentId, reason);
    return { ok: false, action: "cancel", reason };
  }

  // 1b. The sequence must still be active and unpaused. A pause between the
  // claim and this check releases the claim instead of sending; the tick will
  // pick the row up again after resume. No attempt is consumed.
  const sequence = await getSequenceRuntimeState(message.sequenceId);
  if (
    sequence === null ||
    sequence.status !== "active" ||
    sequence.paused_at !== null
  ) {
    return { ok: false, action: "requeue", reason: "sequence_paused" };
  }

  // 2. Suppression is checked immediately before every send.
  if (await isSuppressed(message.leadEmail, domainOf(message.leadEmail))) {
    const reason = "recipient_suppressed";
    await cancelClaimedMessage(message.messageId, reason);
    await cancelRemainingMessages(message.enrollmentId, reason);
    await setEnrollmentStatus(message.enrollmentId, "stopped");
    return { ok: false, action: "stop", reason };
  }

  // 3. Re-check the Gmail thread of the previous step for a reply or bounce.
  const latest = await getLatestSentMessage(message.enrollmentId);
  if (latest !== null && latest.thread_id !== null) {
    // Only the Gmail read is non-fatal. A failure applying a detected signal
    // must abort the send rather than fall through to it.
    let thread: Awaited<ReturnType<typeof getThreadMetadata>> | null = null;
    try {
      thread = await getThreadMetadata(accessToken, latest.thread_id);
    } catch (error) {
      console.error(
        "tick preflight thread check failed:",
        error instanceof Error ? error.name : "unknown error",
      );
      if (isInvalidGrant(error)) {
        await pauseMailbox(message.mailboxId);
        throw error;
      }
      // Non-fatal: continue with the send.
    }

    if (thread !== null) {
      const ownMessageIds = new Set<string>();
      if (latest.gmail_message_id !== null) {
        ownMessageIds.add(latest.gmail_message_id);
      }
      const mailboxAddresses = new Set([message.mailboxAddress.toLowerCase()]);
      const knownThreadIds = new Set([latest.thread_id]);

      for (const raw of thread.messages) {
        const candidate: GmailMessageMeta = {
          id: raw.id,
          threadId: raw.threadId,
          labelIds: raw.labelIds,
          snippet: raw.snippet,
          headers: raw.headers,
        };
        const classification = classifyMessage({
          message: candidate,
          ownMessageIds,
          mailboxAddresses,
          knownThreadIds,
        });

        if (classification.kind === "reply") {
          const reason = "reply_detected";
          await cancelAndSetStatus(message, "replied", reason);
          return { ok: false, action: "cancel", reason };
        }
        if (classification.kind === "bounce") {
          const reason = "bounce_detected";
          await cancelAndSetStatus(message, "bounced", reason);
          await addSuppression({ email: message.leadEmail, reason: "bounce" });
          return { ok: false, action: "bounce", reason };
        }
        if (classification.kind === "unsubscribe") {
          const reason = "unsubscribe_detected";
          await cancelAndSetStatus(message, "stopped", reason);
          await addSuppression({
            email: message.leadEmail,
            reason: "unsubscribe",
          });
          return { ok: false, action: "stop", reason };
        }
        // `own` and `ignore` are not signals.
      }
    }
  }

  // 4. Basic recipient shape; a malformed address can never be sent to.
  if (!hasValidRecipientShape(message.leadEmail)) {
    const reason = "invalid_recipient";
    await failMessage(message.messageId, reason);
    await cancelRemainingMessages(message.enrollmentId, reason);
    await setEnrollmentStatus(message.enrollmentId, "stopped");
    return { ok: false, action: "cancel", reason };
  }

  return { ok: true };
}
