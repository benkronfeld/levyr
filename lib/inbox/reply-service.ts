import "server-only";

import { formatEmailHtml } from "@/lib/email/html";
import { appendSignatureHtml } from "@/lib/engine/signature";
import { classifySendError } from "@/lib/engine/retry";
import { extractBodies } from "@/lib/gmail/body";
import { parseAddress } from "@/lib/gmail/classify";
import {
  findMessageByRfc822Id,
  getThread,
  getThreadMetadata,
  sendMessage,
} from "@/lib/gmail/client";
import { GmailApiError, isInvalidGrant } from "@/lib/gmail/errors";
import { buildMessage } from "@/lib/gmail/mime";
import type {
  GmailMessageRef,
  GmailThreadFull,
  GmailThreadFullMessage,
} from "@/lib/gmail/types";
import { stripQuotedReplyHtml, stripQuotedReplyText } from "@/lib/inbox/quoted-reply";
import {
  buildReplyPlan,
  fallbackReplyRecipient,
  isAutoReplyMessage,
  isNonHumanReplySender,
  type ReplyThreadMessage,
} from "@/lib/inbox/reply";
import { replyHtmlToText } from "@/lib/inbox/reply-text";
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
import { isSuppressed } from "@/lib/supabase/suppression";

/** Error logs carry the error name only, never tokens or message bodies. */
function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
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
}

/** Lowercased domain of an address, or null when there isn't a usable one. */
function domainOf(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at === -1) return null;
  const domain = email.slice(at + 1).trim().toLowerCase();
  return domain === "" ? null : domain;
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

/**
 * Reconciles a `pending` or `unknown` token on a retry. It returns the sent
 * result when the message is found, otherwise null so the caller can refuse
 * with `reply_unknown` (never a blind resend).
 */
async function reconcileExistingReply(
  existing: ExistingManualReply,
  requestThreadId: string,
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

  const outcome = await reconcileSentMessage(
    access.accessToken,
    existing.threadId,
    existing.rfc822MessageId,
  );
  if (outcome.kind !== "sent") return null;

  try {
    await updateManualReply(existing.id, {
      gmailMessageId: outcome.ref.id,
      threadId: outcome.ref.threadId,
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

/** Display name before the angle bracket, with surrounding quotes removed. */
function displayName(fromHeader: string): string | null {
  const angle = fromHeader.indexOf("<");
  if (angle === -1) return null;

  let name = fromHeader.slice(0, angle).trim();
  if (name.startsWith('"') && name.endsWith('"')) {
    name = name.slice(1, -1).trim();
  }
  return name === "" ? null : name;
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

  // Match the send's anchor rules so the composer label names the address the
  // reply will actually go to: skip machine/auto messages, prefer Reply-To,
  // then fall back to the stored recipient exactly as `buildReplyPlan` does.
  let recipient: ThreadRecipient | null = null;
  let anchor: { from: string; replyTo: string | null } | null = null;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    const raw = thread.messages[index];
    if (message === undefined || raw === undefined || message.isOwn) continue;

    const rawFrom = raw.headers.from ?? message.from;
    const replyTo = raw.headers["reply-to"] ?? null;
    const autoSubmitted = raw.headers["auto-submitted"] ?? null;
    if (
      isNonHumanReplySender({ from: rawFrom }) ||
      isAutoReplyMessage({ autoSubmitted })
    ) {
      continue;
    }

    anchor = { from: rawFrom, replyTo };
    break;
  }

  const recipientEmail =
    anchor === null
      ? fallbackReplyRecipient(context.fallbackTo)
      : (parseAddress(anchor.replyTo) ??
        parseAddress(anchor.from) ??
        fallbackReplyRecipient(context.fallbackTo));

  if (recipientEmail !== null) {
    const nameHeader =
      anchor !== null && parseAddress(anchor.replyTo) !== null
        ? (anchor.replyTo ?? "")
        : (anchor?.from ?? "");
    recipient = { name: displayName(nameHeader), email: recipientEmail };
  }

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
    messages,
  };
}

/**
 * Sends an HTML reply in an existing thread and records its plain text in
 * `manual_replies`. The reply reuses the thread's `In-Reply-To` and
 * `References` chain; it adds no pixel, no opt-out footer, and no daily-cap
 * contribution. The HTML part is the authored composer body; the plain-text
 * alternative keeps its paragraph/list breaks, link targets, and image URLs.
 * Suppression is checked immediately before the send. A browser `client_token`
 * is reserved before the send and completed with the Gmail outcome, so a
 * repeated POST returns the recorded result instead of resending; an ambiguous
 * Gmail failure is reconciled from the thread and then the RFC 822 search.
 */
export async function sendReply(
  threadId: string,
  body: string,
  clientToken: string,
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
      const reconciled = await reconcileExistingReply(existing, threadId);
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
    throw new DataError("reply_send_failed");
  }
  const ownAddresses = await getMailboxAddressSet();

  const threadMessages: ReplyThreadMessage[] = metadata.messages.map(
    (message) => {
      const fromEmail = parseAddress(message.headers.from ?? null);
      return {
        id: message.id,
        from: message.headers.from ?? "",
        replyTo: message.headers["reply-to"] ?? null,
        autoSubmitted: message.headers["auto-submitted"] ?? null,
        messageId: message.headers["message-id"] ?? null,
        inReplyTo: message.headers["in-reply-to"] ?? null,
        references: message.headers.references ?? null,
        isOwn: isOwnMessage(message, fromEmail, ownAddresses),
      };
    },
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
  if (plan === null) throw new DataError("thread_not_found");

  // Replying to a replied contact is the point of the Inbox, but an address
  // that unsubscribed or bounced must never be emailed again.
  if (await isSuppressed(plan.to, domainOf(plan.to))) {
    throw new DataError("recipient_suppressed");
  }

  // The mailbox's signature closes the reply, before the document wrap.
  const html = appendSignatureHtml(body, mailbox.signature);
  const text = replyHtmlToText(html);
  const built = buildMessage({
    from: mailbox.address,
    to: plan.to,
    subject: plan.subject,
    body: text,
    // Same email document styling as a sequence send, so a reply composed in
    // Gatherer looks like any other email once it reaches the thread.
    html: formatEmailHtml(html),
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
      const reconciled = await reconcileExistingReply(raced, threadId);
      if (reconciled !== null) return reconciled;
      throw new DataError("reply_unknown");
    }
    logFailure("sendReply.reserve", reserveError);
    throw new DataError("reply_send_failed");
  }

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
      const outcome = await reconcileSentMessage(
        accessToken,
        threadId,
        built.rfc822MessageId,
      );

      if (outcome.kind === "sent") {
        try {
          await updateManualReply(reservedId, {
            gmailMessageId: outcome.ref.id,
            threadId: outcome.ref.threadId,
            status: "sent",
            error: null,
          });
        } catch (recordError) {
          logFailure("sendReply.record", recordError);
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
      throw new DataError("reply_unknown");
    }

    // Definite failure (429, sender-side 4xx): nothing was accepted. A failed
    // row is released on the next same-token retry.
    try {
      await updateManualReply(reservedId, {
        gmailMessageId: null,
        status: "failed",
        error: error instanceof Error ? error.message : "unknown_error",
      });
    } catch {
      // Best effort: the send failure is the error worth surfacing.
    }

    throw new DataError("reply_send_failed");
  }

  // Gmail has accepted the reply. A bookkeeping failure here must not report a
  // send failure: the composer keeps its draft on an error, and the user would
  // send the same reply twice.
  try {
    await updateManualReply(reservedId, {
      gmailMessageId: sent.id,
      status: "sent",
      error: null,
    });
  } catch (error) {
    logFailure("sendReply.record", error);
  }

  return {
    id: sent.id,
    threadId: sent.threadId,
    date: new Date().toISOString(),
  };
}
