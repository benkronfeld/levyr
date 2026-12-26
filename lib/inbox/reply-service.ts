import "server-only";

import { buildQuote } from "@/lib/email/gmail";
import { formatEmailHtml, formatEmailText } from "@/lib/email/html";
import {
  formatFrom,
  loadQuotedMessage,
  loadSenderName,
  loadTimeZone,
} from "@/lib/email/sender";
import { appendSignatureHtml } from "@/lib/engine/signature";
import { classifySendError } from "@/lib/engine/retry";
import { recordAppError } from "@/lib/health/record";
import { errorCode, recordMailboxPaused } from "@/lib/health/failures";
import { extractBodies } from "@/lib/gmail/body";
import { parseAddress } from "@/lib/gmail/classify";
import {
  findMessageByRfc822Id,
  getThread,
  getThreadMetadata,
  sendMessage,
} from "@/lib/gmail/client";
import { findSentMessage, readSentMessageId } from "@/lib/gmail/sent";
import { GmailApiError, isInvalidGrant } from "@/lib/gmail/errors";
import { buildMessage } from "@/lib/gmail/mime";
import type {
  GmailMessageRef,
  GmailThreadFull,
  GmailThreadFullMessage,
} from "@/lib/gmail/types";
import { stripQuotedReplyHtml, stripQuotedReplyText } from "@/lib/inbox/quoted-reply";
import {
  buildReplyOptions,
  matchesShownRecipients,
  resolveReplyRecipients,
} from "@/lib/inbox/recipients";
import { buildReplyPlan, type ReplyThreadMessage } from "@/lib/inbox/reply";
import type { ReplyRecipientsInput } from "@/lib/inbox/schema";
import type {
  ThreadMessageView,
  ThreadRecipient,
  ThreadView,
} from "@/lib/inbox/types";
import { getMailboxAccess } from "@/lib/spike/access";
import {
  deleteManualReply,
  findManualReplyByToken,
  getThreadContext,
  reserveManualReply,
  updateManualReply,
  type ExistingManualReply,
} from "@/lib/supabase/inbox";
import {
  getMailboxAddressSet,
  setMailboxStatus,
} from "@/lib/supabase/mailboxes";
import { DataError } from "@/lib/supabase/pg-errors";
import { stampManualReplyAttempt } from "@/lib/supabase/poll";

/** Error logs carry the error name only, never tokens or message bodies. */
function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** One row per mailbox and code. Never throws. */
async function recordReplyError(
  mailboxId: string | null,
  code: string,
  message: string,
): Promise<void> {
  await recordAppError({
    scope: "inbox",
    code,
    message,
    context: { mailbox_id: mailboxId },
    dedupeKey: `inbox:${code}:${mailboxId}`,
  });
}

/** A revoked/invalid token, or an encrypted token that cannot be decrypted. */
function isAuthFailure(error: unknown): boolean {
  if (isInvalidGrant(error)) return true;
  return error instanceof Error && error.name === "TokenCipherError";
}

/** Best-effort mailbox pause; never hides the original failure. */
async function pauseMailboxBestEffort(mailboxId: string): Promise<void> {
  try {
    await setMailboxStatus(mailboxId, "paused");
  } catch (error) {
    logFailure("reply.pauseMailbox", error);
  }
  await recordMailboxPaused(mailboxId);
}

/** Compare RFC 822 Message-IDs without their angle brackets or whitespace. */
function normalizeMessageId(value: string | null | undefined): string {
  return (value ?? "").replace(/[<>]/g, "").trim();
}

/**
 * Finds a just-sent message in its thread by Message-ID. A thread read is not
 * subject to Gmail search-index lag, so it is the preferred reconciliation
 * source after an ambiguous send.
 */
function findMessageInThread(
  thread: Awaited<ReturnType<typeof getThreadMetadata>>,
  rfc822MessageId: string,
): GmailMessageRef | null {
  const target = normalizeMessageId(rfc822MessageId);
  if (target === "") return null;

  for (const message of thread.messages) {
    if (normalizeMessageId(message.headers["message-id"]) === target) {
      return { id: message.id, threadId: message.threadId };
    }
  }
  return null;
}

/**
 * Looks for an accepted send by Message-ID. The thread read is preferred (the
 * search index lags); a message found either way is `sent`. Anything else is
 * `unknown` — never a definite failure from ambiguous evidence, because the
 * message may still have been accepted.
 */
async function reconcileSentMessage(
  accessToken: string,
  threadId: string,
  rfc822MessageId: string,
): Promise<{ kind: "sent"; ref: GmailMessageRef } | { kind: "unknown" }> {
  try {
    const thread = await getThreadMetadata(accessToken, threadId);
    const found = findMessageInThread(thread, rfc822MessageId);
    if (found !== null) return { kind: "sent", ref: found };
  } catch (error) {
    logFailure("reply.reconcileThread", error);
  }

  try {
    const found = await findMessageByRfc822Id(accessToken, rfc822MessageId);
    if (found !== null) return { kind: "sent", ref: found };
  } catch (error) {
    logFailure("reply.reconcile", error);
  }

  return { kind: "unknown" };
}

/** Best effort: without it a retry can only search by Message-ID. */
async function stampAttempt(id: string, at: Date): Promise<void> {
  try {
    await stampManualReplyAttempt(id, at);
  } catch (error) {
    logFailure("reply.stampAttempt", error);
  }
}

/** Looks for the reply by what Gmail keeps of it: who, what subject, when. */
async function findAttemptedReply(
  accessToken: string,
  existing: ExistingManualReply,
  choice: ReplyRecipientsInput,
): Promise<GmailMessageRef | null> {
  const attemptedAt = Date.parse(existing.sentAt ?? "");
  if (Number.isNaN(attemptedAt)) return null;

  try {
    const context = await getThreadContext(existing.threadId);
    if (context === null) return null;
    const metadata = await getThreadMetadata(accessToken, existing.threadId);
    const ownAddresses = await getMailboxAddressSet();
    const messages = metadata.messages.map((message) =>
      toReplyThreadMessage(message, ownAddresses),
    );
    const options = buildReplyOptions({
      messages,
      ownAddresses,
      fallbackTo: context.fallbackTo,
    });
    const plan = buildReplyPlan({
      messages,
      fallbackTo: context.fallbackTo,
      fallbackSubject:
        metadata.messages[0]?.headers.subject?.trim() || context.fallbackSubject,
    });
    if (options === null || plan === null) return null;
    const to = resolveReplyRecipients(options, choice)?.to[0]?.email;
    if (to === undefined) return null;

    // Anything dated well before the attempt is an earlier message.
    const earlier = metadata.messages.filter(
      (message) => Date.parse(message.headers.date ?? "") < attemptedAt - 30_000,
    );
    const ref = await findSentMessage(accessToken, {
      to,
      subject: plan.subject,
      around: new Date(attemptedAt),
      exclude: new Set(earlier.map((message) => message.id)),
    });
    return ref?.threadId === existing.threadId ? ref : null;
  } catch (error) {
    logFailure("reply.reconcileSent", error);
    return null;
  }
}

/**
 * Reconciles a `pending` or `unknown` token on a retry. It returns the sent
 * result when the message is found, otherwise null so the caller can refuse
 * with `reply_unknown` (never a blind resend).
 */
async function reconcileExistingReply(
  existing: ExistingManualReply,
  requestThreadId: string,
  choice: ReplyRecipientsInput,
): Promise<{
  id: string;
  threadId: string;
  date: string;
  replayed: true;
} | null> {
  if (existing.threadId !== requestThreadId) return null;
  if (existing.rfc822MessageId === null || existing.mailboxId === null) {
    return null;
  }

  let access: Awaited<ReturnType<typeof getMailboxAccess>>;
  try {
    access = await getMailboxAccess(existing.mailboxId);
  } catch (error) {
    if (isAuthFailure(error)) {
      await pauseMailboxBestEffort(existing.mailboxId);
    }
    return null;
  }

  let outcome = await reconcileSentMessage(
    access.accessToken,
    existing.threadId,
    existing.rfc822MessageId,
  );
  if (outcome.kind !== "sent") {
    const ref = await findAttemptedReply(access.accessToken, existing, choice);
    if (ref === null) return null;
    outcome = { kind: "sent", ref };
  }

  try {
    const rfc822MessageId = await readSentMessageId(access.accessToken, outcome.ref.id);
    await updateManualReply(existing.id, {
      gmailMessageId: outcome.ref.id,
      threadId: outcome.ref.threadId,
      ...(rfc822MessageId === null ? {} : { rfc822MessageId }),
      status: "sent",
      error: null,
    });
  } catch (error) {
    logFailure("reply.reconcileRecord", error);
  }

  return {
    id: outcome.ref.id,
    threadId: outcome.ref.threadId,
    date: new Date().toISOString(),
    replayed: true,
  };
}

function isOwnMessage(
  message: { labelIds: readonly string[] },
  fromEmail: string | null,
  ownAddresses: Set<string>,
): boolean {
  if (message.labelIds.some((label) => label.toUpperCase() === "SENT")) {
    return true;
  }
  return fromEmail !== null && ownAddresses.has(fromEmail);
}

/** The headers the reply planner and recipient options read. */
function toReplyThreadMessage(
  message: {
    id: string;
    labelIds: readonly string[];
    headers: Record<string, string>;
  },
  ownAddresses: Set<string>,
): ReplyThreadMessage {
  const fromEmail = parseAddress(message.headers.from ?? null);
  return {
    id: message.id,
    from: message.headers.from ?? "",
    to: message.headers.to ?? null,
    cc: message.headers.cc ?? null,
    replyTo: message.headers["reply-to"] ?? null,
    autoSubmitted: message.headers["auto-submitted"] ?? null,
    messageId: message.headers["message-id"] ?? null,
    inReplyTo: message.headers["in-reply-to"] ?? null,
    references: message.headers.references ?? null,
    isOwn: isOwnMessage(message, fromEmail, ownAddresses),
  };
}

function toThreadMessageView(
  message: GmailThreadFullMessage,
  ownAddresses: Set<string>,
  stripQuote: boolean,
): ThreadMessageView {
  const fromHeader = message.headers.from ?? "";
  const fromEmail = parseAddress(fromHeader);
  const from =
    fromHeader.trim() !== "" ? fromHeader : (fromEmail ?? "Unknown sender");

  const dateHeader = message.headers.date;
  const parsedDate = typeof dateHeader === "string" ? Date.parse(dateHeader) : NaN;

  const bodies = extractBodies(message.payload);

  return {
    id: message.id,
    from,
    fromEmail,
    to: message.headers.to ?? "",
    cc: message.headers.cc ?? "",
    subject: message.headers.subject ?? "",
    date: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : "",
    // A reply carries the message it answers; the conversation already shows
    // that message, so only the reply's own text goes to the thread.
    text:
      stripQuote && bodies.text !== null
        ? stripQuotedReplyText(bodies.text)
        : bodies.text,
    html:
      stripQuote && bodies.html !== null
        ? stripQuotedReplyHtml(bodies.html)
        : bodies.html,
    isOwn: isOwnMessage(message, fromEmail, ownAddresses),
  };
}

/**
 * Opens one Gmail thread for the Inbox: the stored mailbox and recipient
 * context, then the live messages with bodies. Any Gmail failure is surfaced
 * as `thread_not_found` so the UI can show the friendly copy.
 */
export async function openThread(threadId: string): Promise<ThreadView> {
  const context = await getThreadContext(threadId);
  if (context === null || context.mailboxId === null) {
    throw new DataError("thread_not_found");
  }

  let access: Awaited<ReturnType<typeof getMailboxAccess>>;
  try {
    access = await getMailboxAccess(context.mailboxId);
  } catch (error) {
    if (isAuthFailure(error)) {
      await pauseMailboxBestEffort(context.mailboxId);
      throw new DataError("mailbox_not_active");
    }
    logFailure("openThread.access", error);
    throw new DataError("thread_open_failed");
  }
  const { mailbox, accessToken } = access;

  let thread: GmailThreadFull;
  try {
    thread = await getThread(accessToken, threadId);
  } catch (error) {
    if (isAuthFailure(error)) {
      await pauseMailboxBestEffort(context.mailboxId);
      throw new DataError("mailbox_not_active");
    }
    if (
      error instanceof GmailApiError &&
      (error.status === 404 || error.status === 410)
    ) {
      throw new DataError("thread_not_found");
    }
    logFailure("openThread", error);
    throw new DataError("thread_open_failed");
  }

  const ownAddresses = await getMailboxAddressSet();
  const messages = thread.messages.map((message, index) =>
    toThreadMessageView(message, ownAddresses, index > 0),
  );

  // The same options the send resolves, so the composer names the addresses
  // the reply will actually go to.
  const replyOptions = buildReplyOptions({
    messages: thread.messages.map((message) =>
      toReplyThreadMessage(message, ownAddresses),
    ),
    ownAddresses: [...ownAddresses, mailbox.address],
    fallbackTo: context.fallbackTo,
  });
  const recipient: ThreadRecipient | null = replyOptions?.reply.to[0] ?? null;

  const firstSubject = thread.messages[0]?.headers.subject ?? null;
  const subject =
    firstSubject !== null && firstSubject.trim() !== ""
      ? firstSubject
      : (context.fallbackSubject ?? "");

  return {
    threadId,
    subject,
    mailboxAddress: mailbox.address,
    recipient,
    replyOptions,
    messages,
  };
}

/**
 * Sends an HTML reply in an existing thread and records its plain text in
 * `manual_replies`. The reply reuses the thread's `In-Reply-To` and
 * `References` chain; it adds no pixel, no daily-cap
 * contribution. Both MIME parts are shaped like a Gmail web reply, with the
 * answered message quoted under the authored body.
 * A browser `client_token`
 * is reserved before the send and completed with the Gmail outcome, so a
 * repeated POST returns the recorded result instead of resending; an ambiguous
 * Gmail failure is reconciled from the thread and then the RFC 822 search.
 */
export async function sendReply(
  threadId: string,
  body: string,
  clientToken: string,
  choice: ReplyRecipientsInput = { mode: "reply" },
): Promise<{ id: string; threadId: string; date: string; replayed?: boolean }> {
  // Idempotency first. `sent` returns the recorded message; `failed` is a
  // definite pre-accept failure, so the token is released for this retry;
  // `pending`/`unknown` are reconciled from the thread before refusing.
  const existing = await findManualReplyByToken(clientToken);
  if (existing !== null) {
    if (existing.threadId !== threadId) {
      throw new DataError("reply_unknown");
    }

    if (existing.status === "sent" && existing.gmailMessageId !== null) {
      return {
        id: existing.gmailMessageId,
        threadId: existing.threadId,
        date: existing.sentAt ?? new Date().toISOString(),
        // The request's edited body may differ from what was sent; the client
        // must refetch rather than render the current draft as the message.
        replayed: true,
      };
    }

    if (existing.status === "failed") {
      try {
        await deleteManualReply(existing.id);
      } catch (error) {
        logFailure("sendReply.release", error);
        throw new DataError("reply_send_failed");
      }
    } else {
      const reconciled = await reconcileExistingReply(existing, threadId, choice);
      if (reconciled !== null) return reconciled;
      throw new DataError("reply_unknown");
    }
  }

  const context = await getThreadContext(threadId);
  if (context === null || context.mailboxId === null) {
    throw new DataError("thread_not_found");
  }

  let access: Awaited<ReturnType<typeof getMailboxAccess>>;
  try {
    access = await getMailboxAccess(context.mailboxId);
  } catch (error) {
    if (isAuthFailure(error)) {
      await pauseMailboxBestEffort(context.mailboxId);
      throw new DataError("mailbox_not_active");
    }
    logFailure("sendReply.access", error);
    await recordReplyError(context.mailboxId, "reply_access_failed", "A reply was not sent because the mailbox could not be reached.");
    throw new DataError("reply_send_failed");
  }
  const { mailbox, accessToken } = access;
  if (mailbox.status !== "active") {
    throw new DataError("mailbox_not_active");
  }

  let metadata: Awaited<ReturnType<typeof getThreadMetadata>>;
  try {
    metadata = await getThreadMetadata(accessToken, threadId);
  } catch (error) {
    if (isAuthFailure(error)) {
      await pauseMailboxBestEffort(context.mailboxId);
      throw new DataError("mailbox_not_active");
    }
    if (
      error instanceof GmailApiError &&
      (error.status === 404 || error.status === 410)
    ) {
      throw new DataError("thread_not_found");
    }
    logFailure("sendReply.metadata", error);
    await recordReplyError(context.mailboxId, "reply_thread_failed", "A reply was not sent because its thread could not be read.");
    throw new DataError("reply_send_failed");
  }
  const ownAddresses = await getMailboxAddressSet();

  const threadMessages = metadata.messages.map((message) =>
    toReplyThreadMessage(message, ownAddresses),
  );

  // Prefer the live thread's own subject over the stored rendered one: a reply
  // must keep the exact subject its recipients already see.
  const threadSubject = metadata.messages[0]?.headers.subject;
  const plan = buildReplyPlan({
    messages: threadMessages,
    fallbackTo: context.fallbackTo,
    fallbackSubject:
      threadSubject !== undefined && threadSubject.trim() !== ""
        ? threadSubject
        : context.fallbackSubject,
  });
  const options = buildReplyOptions({
    messages: threadMessages,
    ownAddresses: [...ownAddresses, mailbox.address],
    fallbackTo: context.fallbackTo,
  });
  if (plan === null || options === null) {
    throw new DataError("thread_not_found");
  }

  // Both checks come before the token is reserved: nothing has been sent.
  const recipients = resolveReplyRecipients(options, choice);
  if (recipients === null) throw new DataError("invalid_reply_recipient");
  if (
    choice.shown !== undefined &&
    !matchesShownRecipients(recipients, choice.shown)
  ) {
    throw new DataError("reply_recipients_changed");
  }

  // As Gmail web does: the signature closes the reply, and the message being
  // answered is quoted under it.
  const [quoted, senderName, timeZone] = await Promise.all([
    loadQuotedMessage(accessToken, threadId, plan.inReplyTo),
    loadSenderName(accessToken, mailbox.address),
    loadTimeZone(),
  ]);
  const quote = quoted === null ? null : buildQuote({ ...quoted, timeZone });
  const html = appendSignatureHtml(body, mailbox.signature);
  // The stored record keeps only what was written; the sent part adds the quote.
  const text = formatEmailText(html);
  const wireText = formatEmailText(html, quote);
  const built = buildMessage({
    from: formatFrom(senderName, mailbox.address),
    to: recipients.to.map((entry) => entry.email),
    cc: recipients.cc.map((entry) => entry.email),
    subject: plan.subject,
    body: wireText,
    html: formatEmailHtml(html, quote),
    timeZone,
    inReplyTo: plan.inReplyTo ?? undefined,
    references: plan.references,
  });

  // Reserve the token before the one non-idempotent operation. The unique
  // client_token index makes a concurrent second submission fail here, so two
  // requests can never both reach sendMessage.
  let reservedId: string;
  try {
    reservedId = await reserveManualReply({
      mailboxId: context.mailboxId,
      enrollmentId: context.enrollmentId,
      threadId,
      clientToken,
      rfc822MessageId: built.rfc822MessageId,
      body: text,
    });
  } catch (reserveError) {
    const raced = await findManualReplyByToken(clientToken);
    if (raced !== null) {
      if (raced.status === "failed") {
        throw new DataError("reply_send_failed");
      }
      if (
        raced.status === "sent" &&
        raced.gmailMessageId !== null &&
        raced.threadId === threadId
      ) {
        return {
          id: raced.gmailMessageId,
          threadId: raced.threadId,
          date: raced.sentAt ?? new Date().toISOString(),
          replayed: true,
        };
      }
      const reconciled = await reconcileExistingReply(raced, threadId, choice);
      if (reconciled !== null) return reconciled;
      throw new DataError("reply_unknown");
    }
    logFailure("sendReply.reserve", reserveError);
    await recordReplyError(context.mailboxId, "reply_reserve_failed", "A reply was not sent because it could not be saved first.");
    throw new DataError("reply_send_failed");
  }

  const attemptedAt = new Date();
  await stampAttempt(reservedId, attemptedAt);
  let sent: { id: string; threadId: string };
  try {
    sent = await sendMessage(accessToken, built.raw, { threadId });
  } catch (error) {
    logFailure("sendReply", error);

    const kind = classifySendError(error);

    if (kind === "auth") {
      await pauseMailboxBestEffort(context.mailboxId);
      // Nothing was accepted; record a definite failure so the same token can
      // retry after a reconnect.
      try {
        await updateManualReply(reservedId, {
          gmailMessageId: null,
          status: "failed",
          error: "auth",
        });
      } catch (recordError) {
        logFailure("sendReply.record", recordError);
      }
      throw new DataError("mailbox_not_active");
    }

    if (kind === "ambiguous") {
      let outcome = await reconcileSentMessage(
        accessToken,
        threadId,
        built.rfc822MessageId,
      );
      if (outcome.kind !== "sent") {
        // Gmail replaces our Message-ID, so look for what it keeps. Messages
        // already in the thread cannot be this reply.
        try {
          const ref = await findSentMessage(accessToken, {
            to: recipients.to[0]?.email ?? "",
            subject: plan.subject,
            around: attemptedAt,
            exclude: new Set(metadata.messages.map((message) => message.id)),
          });
          if (ref !== null) outcome = { kind: "sent", ref };
        } catch (error) {
          logFailure("sendReply.findSent", error);
        }
      }

      if (outcome.kind === "sent") {
        try {
          const rfc822MessageId = await readSentMessageId(accessToken, outcome.ref.id);
          await updateManualReply(reservedId, {
            gmailMessageId: outcome.ref.id,
            threadId: outcome.ref.threadId,
            ...(rfc822MessageId === null ? {} : { rfc822MessageId }),
            status: "sent",
            error: null,
          });
        } catch (recordError) {
          logFailure("sendReply.record", recordError);
          await recordReplyError(context.mailboxId, "reply_not_recorded", "A reply was sent but could not be saved.");
        }

        return {
          id: outcome.ref.id,
          threadId: outcome.ref.threadId,
          date: new Date().toISOString(),
        };
      }

      // The message may have been accepted; never record this as a definite
      // failure or invite a blind resend.
      try {
        await updateManualReply(reservedId, {
          gmailMessageId: null,
          status: "unknown",
          error: "ambiguous",
        });
      } catch (recordError) {
        logFailure("sendReply.record", recordError);
      }
      // The update above clears `sent_at`.
      await stampAttempt(reservedId, attemptedAt);
      await recordReplyError(context.mailboxId, "reply_unconfirmed", "A reply may or may not have been sent; check Gmail.");
      throw new DataError("reply_unknown");
    }

    // Definite failure (429, sender-side 4xx): nothing was accepted. A failed
    // row is released on the next same-token retry.
    try {
      await updateManualReply(reservedId, {
        gmailMessageId: null,
        status: "failed",
        error: errorCode(error),
      });
    } catch {
      // Best effort: the send failure is the error worth surfacing.
    }
    await recordReplyError(
      context.mailboxId,
      errorCode(error),
      "Gmail refused a reply.",
    );

    throw new DataError("reply_send_failed");
  }

  // Gmail has accepted the reply. A bookkeeping failure here must not report a
  // send failure: the composer keeps its draft on an error, and the user would
  // send the same reply twice.
  try {
    const rfc822MessageId = await readSentMessageId(accessToken, sent.id);
    await updateManualReply(reservedId, {
      gmailMessageId: sent.id,
      ...(rfc822MessageId === null ? {} : { rfc822MessageId }),
      status: "sent",
      error: null,
    });
  } catch (error) {
    logFailure("sendReply.record", error);
    await recordReplyError(context.mailboxId, "reply_not_recorded", "A reply was sent but could not be saved.");
  }

  return {
    id: sent.id,
    threadId: sent.threadId,
    date: new Date().toISOString(),
  };
}
