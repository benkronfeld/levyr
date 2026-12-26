import "server-only";

import { nextValidSendTime } from "@/lib/engine/time-window";
import type { ClaimedMessage } from "@/lib/engine/types";
import { SEQUENCE_MAX_STEPS } from "@/lib/sequences/schema";
import {
  clearAfterSendPending,
  createNextMessage,
  getNextStep,
  markMessageSent,
} from "@/lib/supabase/messages";
import {
  endEnrollmentIfActive,
  getEnrollment,
  setCurrentStep,
} from "@/lib/supabase/enrollments";

const DAY_MS = 86_400_000;

/**
 * Advances the enrollment after a confirmed send: records the step that was
 * sent, then either schedules the next step inside the sequence's send window
 * or marks the enrollment completed when there is no next step.
 *
 * The wait before the next step is that step's own `days_after_previous`
 * (the delay between the previous send and this step), not the current step's.
 */
export async function runAfterSend(
  message: ClaimedMessage,
  sentAtIso: string,
): Promise<void> {
  // A reply/bounce/stop may have landed while this send was being reconciled.
  // Never overwrite a terminal enrollment or queue a follow-up for it.
  const enrollment = await getEnrollment(message.enrollmentId);
  if (enrollment === null || enrollment.status !== "active") {
    await clearAfterSendPending(message.messageId);
    return;
  }

  await setCurrentStep(message.enrollmentId, message.stepPosition);

  const nextStep = await getNextStep(message.sequenceId, message.stepPosition);
  if (nextStep === null || message.stepPosition + 1 >= SEQUENCE_MAX_STEPS) {
    // Conditional: a reply or bounce recorded since the read above must stay.
    await endEnrollmentIfActive(message.enrollmentId, "completed");
    await clearAfterSendPending(message.messageId);
    return;
  }

  const desired = new Date(
    new Date(sentAtIso).getTime() + nextStep.days_after_previous * DAY_MS,
  );
  const scheduledAt = nextValidSendTime(
    desired,
    {
      timezone: message.sequenceTimezone,
      windowDays: message.windowDays,
      windowStart: message.windowStart,
      windowEnd: message.windowEnd,
    },
    new Date(),
  );

  await createNextMessage({
    enrollmentId: message.enrollmentId,
    stepId: nextStep.id,
    mailboxId: message.mailboxId,
    toEmail: message.leadEmail,
    scheduledAt: scheduledAt.toISOString(),
  });

  // Only clear the flag after the next step is durable; a failure above leaves
  // it set so the tick resumes after-send instead of stalling the sequence.
  await clearAfterSendPending(message.messageId);
}

export interface MarkSentInput {
  gmailMessageId: string;
  threadId: string;
  sentAt: string;
  /**
   * Rendered content to persist alongside the sent row. Reconciliation cannot
   * re-render, so it passes whatever the stuck row already has (possibly blank).
   */
  renderedSubject?: string;
  renderedBody?: string;
  renderedBodyText?: string;
}

/**
 * Persists a confirmed send and runs after-send. Used by reconciliation, where
 * the Gmail ids and time are known but the render may no longer be available.
 * A caller that just rendered (the live send path) calls `markMessageSent`
 * with its rendered fields and then `runAfterSend` itself.
 * False when the row was already resolved elsewhere, and nothing advanced.
 */
export async function markSentAndAdvance(
  message: ClaimedMessage,
  input: MarkSentInput,
): Promise<boolean> {
  const marked = await markMessageSent(message.messageId, {
    gmailMessageId: input.gmailMessageId,
    threadId: input.threadId,
    sentAt: input.sentAt,
    renderedSubject: input.renderedSubject ?? "",
    renderedBody: input.renderedBody ?? "",
    renderedBodyText: input.renderedBodyText ?? "",
  });
  if (!marked) return false;

  await runAfterSend(message, input.sentAt);
  return true;
}
