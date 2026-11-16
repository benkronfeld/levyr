import { isUnsubscribeText } from "@/lib/poll/optout-text";

import type {
  Classification,
  ClassifiedKind,
  GmailMessageMeta,
} from "./types";

/**
 * Message classification for the spike checker.
 *
 * Pure module: no environment access, no I/O. Precedence is fixed and
 * load-bearing:
 *   1. own        — a message we sent (never count it as a reply)
 *   2. bounce     — a delivery failure notice
 *   3. unsubscribe — an opt-out request
 *   4. reply      — a human reply
 *   5. ignore     — anything else
 *
 * A bounce inside a known thread is still a bounce, and one of Ben's own
 * replies is still `own` even though it starts with `Re:`.
 */

const EMAIL_TOKEN =
  /[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/;

const BOUNCE_SUBJECT =
  /delivery status notification|undeliverable|delivery (has )?failed|failure notice|returned mail|mail delivery (subsystem|failed)/i;

const MAILER_LOCALS = new Set(["mailer-daemon", "postmaster"]);

const REPLY_SUBJECT = /^\s*re\s*:/i;

/** Case-insensitive header lookup; header keys are normally lowercase. */
function header(
  headers: Record<string, string> | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const direct = headers[name];
  if (typeof direct === "string") return direct;
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  return key === undefined ? undefined : headers[key];
}

function present(value: string | undefined): boolean {
  return value !== undefined && value.trim() !== "";
}

/**
 * Extracts a lowercased email address from a header value, tolerating display
 * names (`"Ben Kronfeld" <Ben@Example.com>`), bare addresses, comments, and
 * angle-bracket wrapping. Returns null for a missing or malformed value.
 */
export function parseAddress(header: string | undefined | null): string | null {
  if (typeof header !== "string") return null;

  const trimmed = header.trim();
  if (trimmed === "") return null;

  const angle = trimmed.match(/<([^<>]*)>/);
  const candidate = (angle ? angle[1] : trimmed).trim();
  if (candidate === "") return null;

  const found = candidate.match(EMAIL_TOKEN);
  return found ? found[0].toLowerCase() : null;
}

export interface ClassifyInput {
  message: GmailMessageMeta;
  ownMessageIds: Set<string>;
  mailboxAddresses: Set<string>;
  knownThreadIds: Set<string>;
}

function result(
  kind: ClassifiedKind,
  senderEmail: string | null,
  matchedRule: string,
  reason: string,
): Classification {
  return { kind, senderEmail, matchedRule, reason };
}

export function classifyMessage(input: ClassifyInput): Classification {
  const { message, ownMessageIds, mailboxAddresses, knownThreadIds } = input;
  const headers = message.headers ?? {};
  const senderEmail = parseAddress(header(headers, "from"));
  const subject = header(headers, "subject") ?? "";
  const snippet = message.snippet ?? "";

  // 1. own — SENT label, a message id we already recorded, or our own mailbox.
  if ((message.labelIds ?? []).some((label) => label.toUpperCase() === "SENT")) {
    return result("own", senderEmail, "own.sent_label", "Message carries the SENT label");
  }
  if (ownMessageIds.has(message.id)) {
    return result("own", senderEmail, "own.message_id", "Message id was sent by us");
  }
  if (senderEmail !== null && mailboxAddresses.has(senderEmail)) {
    return result("own", senderEmail, "own.mailbox_address", "Sender is one of our mailboxes");
  }

  // 2. bounce — delivery failure notices, before unsubscribe/reply.
  const rawFrom = header(headers, "from") ?? "";
  const fromLower = rawFrom.toLowerCase();
  const senderLocal = senderEmail?.split("@")[0] ?? "";
  if (
    fromLower.includes("mail delivery subsystem") ||
    MAILER_LOCALS.has(senderLocal)
  ) {
    return result(
      "bounce",
      senderEmail,
      "bounce.mailer_daemon",
      "Sender looks like a mail delivery agent",
    );
  }
  if (present(header(headers, "x-failed-recipients"))) {
    return result(
      "bounce",
      senderEmail,
      "bounce.failed_recipients",
      "Message lists failed recipients",
    );
  }
  // Auto-Submitted alone is not a bounce: vacation responders use
  // `auto-replied` too. Only a delivery-status report counts.
  const contentType = (header(headers, "content-type") ?? "").toLowerCase();
  if (
    contentType.includes("multipart/report") &&
    /report-type\s*=\s*"?(delivery-status|failure)/.test(contentType)
  ) {
    return result(
      "bounce",
      senderEmail,
      "bounce.multipart_report",
      "Message is a delivery-status report",
    );
  }
  if (BOUNCE_SUBJECT.test(subject)) {
    return result(
      "bounce",
      senderEmail,
      "bounce.subject",
      "Subject looks like a delivery failure notice",
    );
  }

  // 3. automatic replies — vacation responders and read receipts carry
  // Auto-Submitted and often threading headers. They are not human replies and
  // must never stop a sequence.
  const autoSubmitted = (header(headers, "auto-submitted") ?? "").trim().toLowerCase();
  if (autoSubmitted !== "" && autoSubmitted !== "no") {
    return result(
      "ignore",
      senderEmail,
      "auto.auto_submitted",
      "Automatic reply, not a human",
    );
  }

  // 4. unsubscribe — opt-out language in the subject or snippet. The matcher
  // lives in `lib/poll/optout-text.ts` so the poll and its tests share it.
  if (isUnsubscribeText(subject)) {
    return result(
      "unsubscribe",
      senderEmail,
      "unsubscribe.subject",
      "Subject asks to opt out",
    );
  }
  if (isUnsubscribeText(snippet)) {
    return result(
      "unsubscribe",
      senderEmail,
      "unsubscribe.snippet",
      "Snippet asks to opt out",
    );
  }

  // 4. reply — threading headers, a Re: subject, or a known thread.
  if (present(header(headers, "in-reply-to")) || present(header(headers, "references"))) {
    return result(
      "reply",
      senderEmail,
      "reply.headers",
      "Message carries threading headers",
    );
  }
  if (REPLY_SUBJECT.test(subject)) {
    return result("reply", senderEmail, "reply.subject", "Subject starts with Re:");
  }
  if (knownThreadIds.has(message.threadId)) {
    return result(
      "reply",
      senderEmail,
      "reply.thread",
      "Message is in a thread we started",
    );
  }

  return result("ignore", senderEmail, "ignore", "No reply, bounce, or opt-out signal");
}
