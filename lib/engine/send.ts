import "server-only";

import { buildMessage } from "@/lib/gmail/mime";
import { findMessageByRfc822Id, sendMessage } from "@/lib/gmail/client";
import { findSentMessage, readSentMessageId } from "@/lib/gmail/sent";
import { isInvalidGrant } from "@/lib/gmail/errors";
import type { GmailMessageRef } from "@/lib/gmail/types";
import { TokenCipherError } from "@/lib/crypto/token-cipher";
import { buildQuote } from "@/lib/email/gmail";
import { formatEmailHtml } from "@/lib/email/html";
import {
  formatFrom,
  loadQuotedMessage,
  loadSenderName,
  loadTimeZone,
} from "@/lib/email/sender";
import { recordAppError } from "@/lib/health/record";
import { errorCode, recordMailboxPaused } from "@/lib/health/failures";
import type { ErrorScope } from "@/lib/health/types";
import { normalizeSubjectForReply } from "@/lib/inbox/reply";
import { pixelBaseUrl } from "@/lib/env";
import { runAfterSend } from "@/lib/engine/after-send";
import { runPreflight, type PreflightResult } from "@/lib/engine/preflight";
import {
  classifySendError,
  MAX_ATTEMPTS,
  retryDelaySeconds,
} from "@/lib/engine/retry";
import { renderEmail, RenderError, type RenderedEmail } from "@/lib/engine/render";
import {
  hasSubjectSource,
  resolveThreadPlan,
  type ThreadAnchor,
} from "@/lib/engine/thread";
import {
  toClaimedMessage,
  type ClaimedMessage,
  type ClaimedMessageRow,
  type SendOutcome,
} from "@/lib/engine/types";
import { getMailboxAccess } from "@/lib/spike/access";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { stopEnrollmentIfActive } from "@/lib/supabase/enrollments";
import { setMailboxStatus } from "@/lib/supabase/mailboxes";
import {
  cancelRemainingMessages,
  failMessage,
  getLatestSentMessage,
  getLatestSentSubjectWithText,
  markMessageSent,
  requeueClaimedMessage,
  setMessageContent,
  setMessageRfc822Id,
  rescheduleMessage,
  setMessageRecipient,
} from "@/lib/supabase/messages";

const ERROR_TEXT_MAX = 500;
/** How long a send waits after its safety checks failed to run. */
const PREFLIGHT_RETRY_MS = 5 * 60_000;

/**
 * Claims at most one due message through the `claim_due_message()` RPC. The RPC
 * locks the message and mailbox atomically, so concurrent ticks never see the
 * same row, and returns an empty array when nothing is due.
 */
export async function claimDueMessage(): Promise<ClaimedMessage | null> {
  const { data, error } = await supabaseAdmin().rpc("claim_due_message");

  if (error) {
    throw new Error(`claimDueMessage failed: ${error.message}`);
  }

  const rows = (data ?? []) as ClaimedMessageRow[];
  const first = rows[0];
  return first === undefined ? null : toClaimedMessage(first);
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown error";
}

function errorText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, ERROR_TEXT_MAX);
}

function isTokenFailure(error: unknown): boolean {
  return error instanceof TokenCipherError || isInvalidGrant(error);
}

/** One row per mailbox and code. Never throws. */
async function recordSendError(
  mailboxId: string,
  code: string,
  text: string,
  scope: ErrorScope = "send",
): Promise<void> {
  await recordAppError({
    scope,
    code,
    message: text,
    context: { mailbox_id: mailboxId },
    dedupeKey: `${scope}:${code}:${mailboxId}`,
  });
}

/** Best-effort pause; never masks the original token failure. */
async function pauseMailbox(id: string): Promise<void> {
  try {
    await setMailboxStatus(id, "paused");
  } catch (error) {
    console.error("tick pause mailbox failed:", errorName(error));
  }
  await recordMailboxPaused(id);
}

/** Requeues without consuming an attempt; a failure here leaves the row
 * `sending`, which reconciliation owns. */
async function requeueQuietly(
  messageId: string,
  nextAttemptAt: string | null = null,
): Promise<void> {
  try {
    await requeueClaimedMessage(messageId, nextAttemptAt);
  } catch (error) {
    console.error("tick requeue failed:", errorName(error));
    await recordAppError({
      scope: "send",
      code: "requeue_failed",
      message: "A claimed message could not be put back in the queue.",
      context: { message_id: messageId },
    });
  }
}

async function failAndStop(
  message: ClaimedMessage,
  reason: string,
): Promise<void> {
  // Stop the enrollment first: the claim requires an active enrollment, so
  // this blocks later steps even if the cancel or fail write is lost.
  // Only while active: a reply or bounce recorded meanwhile stays.
  await stopEnrollmentIfActive(message.enrollmentId);
  await cancelRemainingMessages(message.enrollmentId, reason);
  await failMessage(message.messageId, reason);
}

/** Best effort: the send is already recorded, whatever happens here. */
async function recordSentMessageId(
  messageId: string,
  accessToken: string,
  gmailMessageId: string,
): Promise<void> {
  const id = await readSentMessageId(accessToken, gmailMessageId);
  if (id === null) return;
  try {
    await setMessageRfc822Id(messageId, id);
  } catch (error) {
    console.error("tick message id not stored:", errorName(error));
  }
}

/**
 * A send failed with an unknown outcome. Look the RFC 822 Message-ID up in
 * Gmail exactly once: found means it was actually accepted, so persist and
 * advance; not found (or a lookup error) leaves the row `sending` for the
 * reconciliation path. Never resend.
 */
async function reconcileAmbiguousSend(
  message: ClaimedMessage,
  accessToken: string,
  rendered: RenderedEmail,
  attemptedAt: Date,
): Promise<SendOutcome> {
  let ref: GmailMessageRef | null;
  try {
    ref =
      (await findMessageByRfc822Id(accessToken, message.rfc822MessageId)) ??
      (await findSentMessage(accessToken, {
        to: message.leadEmail ?? "",
        subject: rendered.subject,
        around: attemptedAt,
      }));
  } catch (error) {
    console.error("tick ambiguous reconcile failed:", errorName(error));
    await recordSendError(message.mailboxId, "send_unconfirmed_pending", "A send may or may not have gone out and could not be looked up.");
    return { status: "ambiguous" };
  }

  if (ref === null) {
    await recordSendError(message.mailboxId, "send_unconfirmed_pending", "A send may or may not have gone out and could not be looked up.");
    return { status: "ambiguous" };
  }

  const sentAt = new Date().toISOString();
  let persisted = true;
  try {
    // False: reconcile resolved the row first and owns what follows.
    persisted = await markMessageSent(message.messageId, {
      gmailMessageId: ref.id,
      threadId: ref.threadId,
      sentAt,
      renderedSubject: rendered.subject,
      renderedBody: rendered.html,
      renderedBodyText: rendered.text,
    });
  } catch (error) {
    persisted = false;
    console.error("tick send persisted:false (ambiguous)", errorName(error));
    await recordSendError(message.mailboxId, "persist_failed", "An email was sent but could not be saved; it will be reconciled.");
  }

  if (persisted) {
    await recordSentMessageId(message.messageId, accessToken, ref.id);
    try {
      await runAfterSend(message, sentAt);
    } catch (error) {
      console.error("tick after-send failed:", errorName(error));
      await recordSendError(message.mailboxId, "after_send_failed", "Scheduling the next step failed after a send.");
    }
  }

  return { status: "sent", gmailMessageId: ref.id, threadId: ref.threadId };
}

/**
 * Maps one `sendMessage` failure to its outcome:
 * - auth → pause the mailbox and requeue without consuming an attempt;
 * - retryable under the attempt cap → `scheduled` with a backoff;
 * - retryable exhausted → failed, remaining cancelled, enrollment stopped;
 * - permanent → failed, remaining cancelled, enrollment bounced;
 * - ambiguous → one RFC 822 lookup, then either sent or left `sending`.
 */
async function handleSendError(
  message: ClaimedMessage,
  error: unknown,
  accessToken: string,
  rendered: RenderedEmail,
  attemptedAt: Date,
): Promise<SendOutcome> {
  const kind = classifySendError(error);

  if (kind === "auth") {
    await pauseMailbox(message.mailboxId);
    await requeueQuietly(message.messageId);
    return { status: "paused", error: "mailbox_token_invalid" };
  }

  if (kind === "retryable") {
    const delay = retryDelaySeconds(message.attempts);
    if (delay !== null && message.attempts < MAX_ATTEMPTS) {
      const nextAttemptAt = new Date(
        Date.now() + delay * 1000,
      ).toISOString();
      await rescheduleMessage(message.messageId, {
        nextAttemptAt,
        error: errorText(error),
      });
      await recordSendError(message.mailboxId, errorCode(error), "Gmail refused a send; it will be retried.");
      return { status: "retry_scheduled", nextAttemptAt };
    }

    const reason = "retry_exhausted";
    await failAndStop(message, reason);
    await recordSendError(message.mailboxId, reason, "A send failed on every attempt, so its sequence was stopped.");
    return { status: "failed", error: reason };
  }

  if (kind === "ambiguous") {
    return reconcileAmbiguousSend(message, accessToken, rendered, attemptedAt);
  }

  // Sender-side 4xx (invalid raw, payload too large, failed precondition) is
  // not proof of a bad recipient. Fail and stop without marking a bounce; the
  // bounce poll is the reliable path for genuinely undeliverable addresses.
  const reason = "send_rejected";
  // Only while active: a reply or bounce recorded meanwhile stays.
  await stopEnrollmentIfActive(message.enrollmentId);
  await cancelRemainingMessages(message.enrollmentId, reason);
  await failMessage(message.messageId, reason);
  await recordSendError(message.mailboxId, reason, "Gmail rejected a send, so its sequence was stopped.");
  return { status: "failed", error: reason };
}

/**
 * Sends one already-claimed message through the mailbox's Gmail account.
 *
 * The row is claimed (`sending`) before this runs and always ends up either
 * `sent`, back in the queue, terminal, or left `sending` for reconciliation.
 * A send is never attempted twice; an uncertain outcome is looked up by
 * RFC 822 Message-ID instead.
 */
export async function sendClaimedMessage(
  message: ClaimedMessage,
): Promise<SendOutcome> {
  // Bounce blocking reads the snapshotted `to_email`, while the send uses the
  // live lead email. Persist the actual recipient before sending.
  try {
    await setMessageRecipient(message.messageId, message.leadEmail);
  } catch (error) {
    // Hold the claim rather than send with a stale snapshot.
    console.error("tick recipient update failed:", errorName(error));
    await requeueQuietly(message.messageId);
    await recordSendError(message.mailboxId, "recipient_update_failed", "A send was postponed because its recipient could not be saved.");
    return { status: "requeued", reason: "recipient_update_failed" };
  }

  // 1. Access token. A dead token pauses the mailbox and requeues the claim.
  // The same read carries the mailbox's signature for the render below.
  let accessToken: string;
  let signatureHtml: string | null = null;
  try {
    const access = await getMailboxAccess(message.mailboxId);
    accessToken = access.accessToken;
    signatureHtml = access.mailbox.signature;
  } catch (error) {
    if (isTokenFailure(error)) {
      await pauseMailbox(message.mailboxId);
      await requeueQuietly(message.messageId);
      return { status: "paused", error: "mailbox_token_invalid" };
    }
    if (error instanceof Error && error.message === "mailbox_not_found") {
      await failAndStop(message, "mailbox_not_found");
      await recordSendError(message.mailboxId, "mailbox_not_found", "A send failed because its mailbox no longer exists.");
      return { status: "failed", error: "mailbox_not_found" };
    }
    // Nothing has been sent yet, so a requeue is safe and avoids a transient
    // DB/network blip being recorded later as an unconfirmed send.
    console.error("tick mailbox access failed:", errorName(error));
    await requeueQuietly(message.messageId);
    await recordSendError(message.mailboxId, "mailbox_access_failed", "A send was postponed because the mailbox could not be reached.");
    return { status: "requeued", reason: "mailbox_access_failed" };
  }

  // 2. Live preflight. It applies its own side effects (cancel/bounce/stop).
  let preflight: PreflightResult;
  try {
    preflight = await runPreflight(message, accessToken);
  } catch (error) {
    if (isTokenFailure(error)) {
      await pauseMailbox(message.mailboxId);
      await requeueQuietly(message.messageId);
      return { status: "paused", error: "mailbox_token_invalid" };
    }
    // The preflight only reads; nothing was sent, so requeue for the next tick.
    console.error("tick preflight failed:", errorName(error));
    await requeueQuietly(
      message.messageId,
      new Date(Date.now() + PREFLIGHT_RETRY_MS).toISOString(),
    );
    await recordSendError(
      message.mailboxId,
      "preflight_failed",
      "A send was postponed because its safety checks failed to run.",
      "preflight",
    );
    return { status: "requeued", reason: "preflight_failed" };
  }
  if (!preflight.ok) {
    if (preflight.action === "requeue") {
      // The sequence was paused or left active after the claim. Release the
      // row without consuming an attempt and send nothing. A requeue failure
      // must not fail the tick; reconciliation owns the stuck row.
      await requeueQuietly(message.messageId);
      return { status: "requeued", reason: preflight.reason };
    }
    // A reply or bounce is a normal stop; a bad address is a failed send.
    if (preflight.reason === "invalid_recipient") {
      await recordSendError(
        message.mailboxId,
        preflight.reason,
        "A send failed because the recipient address is not valid.",
        "preflight",
      );
    }
    return { status: "failed", error: preflight.reason };
  }

  // 3. Render the subject/HTML/text with the tracking pixel, which
  // needs the public base URL;
  // without it the send still goes out, just without the link.
  const base = pixelBaseUrl();
  const pixelUrl =
    base === null ? null : `${base}/api/t/o/${message.trackingToken}`;

  // 3a. Decide the thread before rendering. A follow-up with no subject of its
  // own replies in the thread of the enrollment's most recent sent email and
  // reuses that email's subject; anything else starts a new thread.
  let anchor: ThreadAnchor | null = null;
  // The email a follow-up replies to, quoted under it as Gmail does.
  let previous: { html: string | null; sentAt: string | null } | null = null;
  if (!hasSubjectSource(message) && message.stepPosition > 0) {
    try {
      const latest = await getLatestSentMessage(message.enrollmentId);
      // A reconciled ambiguous send can store a blank rendered subject; take
      // the newest non-blank subject from the same enrollment so a threaded
      // follow-up replies instead of failing as missing_anchor.
      const renderedSubject =
        latest === null
          ? null
          : (latest.rendered_subject ?? "").trim() === ""
            ? await getLatestSentSubjectWithText(message.enrollmentId)
            : latest.rendered_subject;
      previous =
        latest === null
          ? null
          : { html: latest.rendered_body, sentAt: latest.sent_at };
      anchor =
        latest === null
          ? null
          : {
              threadId: latest.thread_id,
              rfc822MessageId: latest.rfc822_message_id,
              renderedSubject,
            };
    } catch (error) {
      // Nothing has been sent yet; requeue instead of leaving an ambiguous
      // row that reconciliation would eventually declare unconfirmed.
      console.error("tick thread anchor failed:", errorName(error));
      await requeueQuietly(message.messageId);
      await recordSendError(message.mailboxId, "thread_anchor_failed", "A follow-up was postponed because its thread could not be read.");
      return { status: "requeued", reason: "thread_anchor_failed" };
    }
  }

  const threadPlan = resolveThreadPlan({
    stepPosition: message.stepPosition,
    templateSubject: message.templateSubject,
    subjectOverride: message.subjectOverride,
    anchor,
  });

  if (threadPlan.mode === "missing_anchor") {
    const reason = "thread_anchor_missing";
    console.error("tick thread anchor missing");
    await failAndStop(message, reason);
    await recordSendError(message.mailboxId, reason, "A follow-up had no thread to reply to, so its sequence was stopped.");
    return { status: "failed", error: reason };
  }

  let rendered: RenderedEmail;
  try {
    rendered = renderEmail({
      // A threaded follow-up reuses the anchor's already-rendered subject.
      subject:
        threadPlan.mode === "reply"
          ? threadPlan.subject
          : message.templateSubject,
      bodyHtml: message.templateBody,
      lead: {
        full_name: message.leadFullName,
        company: message.leadCompany,
        job_title: message.leadJobTitle,
      },
      subjectOverride: message.subjectOverride,
      bodyOverride: message.bodyOverride,
      pixelUrl,
      signatureHtml,
    });
  } catch (error) {
    const reason =
      error instanceof RenderError ? `render_${error.code}` : "render_failed";
    console.error("tick render failed:", error instanceof RenderError ? error.code : errorName(error));
    await failAndStop(message, reason);
    await recordSendError(message.mailboxId, reason, "An email could not be rendered, so its sequence was stopped.");
    return { status: "failed", error: reason };
  }

  // Gmail's markup, quoted history, `From` name, and `Re:` subject go on here,
  // at the last point before encoding. The renderer itself stays a bare
  // fragment for the preview editors.
  const [senderName, timeZone] = await Promise.all([
    loadSenderName(accessToken, message.mailboxAddress),
    loadTimeZone(message.sequenceTimezone),
  ]);
  let quote: { html: string; text: string } | null = null;
  if (threadPlan.mode === "reply") {
    const stored =
      previous !== null && previous.html && previous.sentAt
        ? {
            fromName: senderName,
            fromEmail: message.mailboxAddress,
            date: new Date(previous.sentAt),
            html: previous.html,
            text: null,
          }
        : null;
    // A reconciled send has no stored body; read it back from the thread.
    const source =
      stored ??
      (await loadQuotedMessage(accessToken, threadPlan.threadId, threadPlan.inReplyTo));
    quote = source === null ? null : buildQuote({ ...source, timeZone });
    const base = normalizeSubjectForReply(rendered.subject);
    rendered = { ...rendered, subject: base === null ? "Re:" : `Re: ${base}` };
  }
  const wireText = quote === null ? rendered.text : `${rendered.text}\n\n${quote.text}`;
  // The stored snapshot keeps the quote in its HTML, for the next follow-up,
  // and only the authored text.
  rendered = { ...rendered, html: formatEmailHtml(rendered.html, quote) };

  // 4. Encode the MIME message. Header injection and encoding failures are
  // terminal: the message can never be sent as constructed.
  let raw: string;
  try {
    raw = buildMessage({
      from: formatFrom(senderName, message.mailboxAddress),
      to: message.leadEmail,
      subject: rendered.subject,
      body: wireText,
      text: wireText,
      timeZone,
      html: rendered.html,
      rfc822MessageId: message.rfc822MessageId,
      inReplyTo:
        threadPlan.mode === "reply"
          ? (threadPlan.inReplyTo ?? undefined)
          : undefined,
      references: threadPlan.mode === "reply" ? threadPlan.references : [],
    }).raw;
  } catch (error) {
    console.error("tick build message failed:", errorName(error));
    await failAndStop(message, "build_failed");
    await recordSendError(message.mailboxId, "build_failed", "An email could not be built, so its sequence was stopped.");
    return { status: "failed", error: "build_failed" };
  }

  // 5. Send. A threaded follow-up passes the anchor's thread id so Gmail puts
  // it in the existing conversation; anything else starts a new thread.
  try {
    await setMessageContent(message.messageId, {
      renderedSubject: rendered.subject,
      renderedBody: rendered.html,
      renderedBodyText: rendered.text,
    });
  } catch (error) {
    console.error("tick content snapshot failed:", errorName(error));
    await recordSendError(message.mailboxId, "snapshot_failed", "The content of an email could not be saved before sending.");
  }

  const attemptedAt = new Date();
  let sent: { id: string; threadId: string };
  try {
    sent = await sendMessage(
      accessToken,
      raw,
      threadPlan.mode === "reply" ? { threadId: threadPlan.threadId } : {},
    );
  } catch (error) {
    return handleSendError(message, error, accessToken, rendered, attemptedAt);
  }

  const sentAt = new Date().toISOString();
  let persisted = true;
  try {
    // False: reconcile resolved the row first and owns what follows.
    persisted = await markMessageSent(message.messageId, {
      gmailMessageId: sent.id,
      threadId: sent.threadId,
      sentAt,
      renderedSubject: rendered.subject,
      renderedBody: rendered.html,
      renderedBodyText: rendered.text,
    });
  } catch (error) {
    persisted = false;
    console.error("tick send persisted:false", errorName(error));
    await recordSendError(message.mailboxId, "persist_failed", "An email was sent but could not be saved; it will be reconciled.");
  }

  // If the persist failed, the row stays `sending` and reconciliation will
  // mark it sent and run after-send. Running after-send here too could create
  // the next step twice, so it is skipped in that case.
  if (persisted) {
    await recordSentMessageId(message.messageId, accessToken, sent.id);
    try {
      await runAfterSend(message, sentAt);
    } catch (error) {
      // The send is already durable; log and keep the sent outcome.
      console.error("tick after-send failed:", errorName(error));
      await recordSendError(message.mailboxId, "after_send_failed", "Scheduling the next step failed after a send.");
    }
  }

  return { status: "sent", gmailMessageId: sent.id, threadId: sent.threadId };
}
