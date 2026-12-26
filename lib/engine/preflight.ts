import "server-only";

import { SEQUENCE_MAX_STEPS } from "@/lib/sequences/schema";
import type { GmailMessageMeta } from "@/lib/gmail/types";
import { classifyMessage } from "@/lib/gmail/classify";
import { GmailApiError, isInvalidGrant } from "@/lib/gmail/errors";
import { getThreadMetadata } from "@/lib/gmail/client";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  endEnrollmentIfActive,
  getEnrollment,
} from "@/lib/supabase/enrollments";
import {
  cancelRemainingMessages,
  failMessage,
  getSentThreadRefs,
} from "@/lib/supabase/messages";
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
    .eq("id", messageId)
    // Compare-and-set: never turn a row that was resolved as sent into cancelled.
    .eq("status", "sending");

  if (error) {
    throw new Error(`cancelClaimedMessage failed: ${error.message}`);
  }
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
  status: "replied" | "bounced" | "completed",
  reason: string,
): Promise<void> {
  await cancelClaimedMessage(message.messageId, reason);
  await cancelRemainingMessages(message.enrollmentId, reason);
  await endEnrollmentIfActive(message.enrollmentId, status);
}

/**
 * Live checks immediately before a send. Side effects are applied here: the
 * claimed row is cancelled, remaining steps are cancelled, and the enrollment
 * is updated to match the signal.
 *
 * A Gmail thread read failure other than a 404 is rethrown so the caller can
 * requeue the claim; an invalid grant also pauses the mailbox first.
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

  // 2. A sequence sends one intro and a limited number of follow-ups. Rows past
  // the limit (from sequences launched before it existed) are never sent.
  if (message.stepPosition >= SEQUENCE_MAX_STEPS) {
    const reason = "follow_up_limit";
    await cancelAndSetStatus(message, "completed", reason);
    return { ok: false, action: "cancel", reason };
  }

  // 3. Re-check every Gmail thread of this enrollment for a reply or bounce. A
  // follow-up with its own subject starts a new thread, and an answer to an
  // earlier one counts just the same.
  const sent = await getSentThreadRefs(message.enrollmentId);
  const ownMessageIds = new Set(
    sent.flatMap((row) => row.gmail_message_id ?? []),
  );
  const knownThreadIds = new Set(sent.flatMap((row) => row.thread_id ?? []));
  const mailboxAddresses = new Set([message.mailboxAddress.toLowerCase()]);
  for (const threadId of knownThreadIds) {
    // Only the Gmail read is guarded. A failure applying a detected signal
    // must abort the send rather than fall through to it.
    let thread: Awaited<ReturnType<typeof getThreadMetadata>>;
    try {
      thread = await getThreadMetadata(accessToken, threadId);
    } catch (error) {
      // A deleted thread holds no signal.
      if (error instanceof GmailApiError && error.status === 404) continue;
      console.error(
        "tick preflight thread check failed:",
        error instanceof Error ? error.name : "unknown error",
      );
      if (isInvalidGrant(error)) await pauseMailbox(message.mailboxId);
      // An unread thread may hold a reply: never send without checking it.
      throw error;
    }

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
        return { ok: false, action: "bounce", reason };
      }
      // `own` and `ignore` are not signals.
    }
  }

  // 4. Basic recipient shape; a malformed address can never be sent to.
  if (!hasValidRecipientShape(message.leadEmail)) {
    const reason = "invalid_recipient";
    await failMessage(message.messageId, reason);
    await cancelRemainingMessages(message.enrollmentId, reason);
    await endEnrollmentIfActive(message.enrollmentId, "stopped");
    return { ok: false, action: "cancel", reason };
  }

  return { ok: true };
}
