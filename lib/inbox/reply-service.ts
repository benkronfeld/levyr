import "server-only";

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
import { buildReplyPlan, type ReplyThreadMessage } from "@/lib/inbox/reply";
import { replyHtmlToText } from "@/lib/inbox/reply-text";
import type {
  ThreadMessageView,
  ThreadRecipient,
  ThreadView,
} from "@/lib/inbox/types";
import { getMailboxAccess } from "@/lib/spike/access";
import { getThreadContext, insertManualReply } from "@/lib/supabase/inbox";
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
    text: bodies.text,
    html: bodies.html,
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
  const messages = thread.messages.map((message) =>
    toThreadMessageView(message, ownAddresses),
  );

  let recipient: ThreadRecipient | null = null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message === undefined || message.isOwn) continue;
    if (message.fromEmail === null) continue;

    const rawFrom = thread.messages[index]?.headers.from ?? message.from;
    recipient = { name: displayName(rawFrom), email: message.fromEmail };
    break;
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
 * Suppression is checked immediately before the send, and an ambiguous Gmail
 * failure is reconciled by the RFC 822 Message-ID so the user never sends the
 * same reply twice.
 */
export async function sendReply(
  threadId: string,
  body: string,
): Promise<{ id: string; threadId: string; date: string }> {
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

  const text = replyHtmlToText(body);
  const built = buildMessage({
    from: mailbox.address,
    to: plan.to,
    subject: plan.subject,
    body: text,
    html: body,
    inReplyTo: plan.inReplyTo ?? undefined,
    references: plan.references,
  });

  let sent: { id: string; threadId: string };
  try {
    sent = await sendMessage(accessToken, built.raw, { threadId });
  } catch (error) {
    logFailure("sendReply", error);

    const kind = classifySendError(error);
    if (kind === "auth") {
      await pauseMailboxBestEffort(context.mailboxId);
      throw new DataError("mailbox_not_active");
    }

    // A timeout, dropped response, or 5xx can arrive after Gmail accepted the
    // message. Reconcile by the RFC 822 Message-ID before reporting failure,
    // otherwise the user's retry would send the reply twice.
    if (kind === "ambiguous") {
      let found: GmailMessageRef | null = null;
      try {
        found = await findMessageByRfc822Id(
          accessToken,
          built.rfc822MessageId,
        );
      } catch (lookupError) {
        logFailure("sendReply.reconcile", lookupError);
      }

      if (found !== null) {
        try {
          await insertManualReply({
            mailboxId: context.mailboxId,
            enrollmentId: context.enrollmentId,
            threadId: found.threadId,
            gmailMessageId: found.id,
            body: text,
            status: "sent",
            error: null,
          });
        } catch (recordError) {
          logFailure("sendReply.record", recordError);
        }

        return {
          id: found.id,
          threadId: found.threadId,
          date: new Date().toISOString(),
        };
      }
    }

    try {
      await insertManualReply({
        mailboxId: context.mailboxId,
        enrollmentId: context.enrollmentId,
        threadId,
        gmailMessageId: null,
        body: text,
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
    await insertManualReply({
      mailboxId: context.mailboxId,
      enrollmentId: context.enrollmentId,
      threadId: sent.threadId,
      gmailMessageId: sent.id,
      body: text,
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
