/**
 * Pure reply-threading planner for the M6 Inbox.
 *
 * A reply goes to the person who last wrote in the thread, so the plan is
 * anchored on the last inbound message (never one of our own). That anchor
 * supplies the recipient, the `In-Reply-To` Message-ID, and the tail of the
 * `References` chain, so the reply lands in the same Gmail conversation.
 *
 * Rules, in order:
 *   - The anchor is the last message whose `isOwn` is false, in array order,
 *     skipping mailer-daemon/postmaster notices and auto-submitted messages
 *     (a DSN or vacation responder is never the person to reply to).
 *     Own messages after it change nothing.
 *   - `to` = the anchor's parsed Reply-To address, else its From address; when
 *     neither resolves, the stored message recipient (`fallbackTo`) is used if
 *     it is a bare email address. Otherwise there is no plan.
 *   - `subject` = the stored rendered subject with any repeated `Re:` prefixes
 *     stripped, prefixed once with `Re: `. A blank base becomes `"Re:"`.
 *   - `inReplyTo` = the anchor's Message-ID, angle brackets preserved.
 *   - `references` = the anchor's References chain plus its own Message-ID,
 *     de-duplicated in first-seen order, keeping the newest 20 entries.
 *
 * No I/O and no `server-only`: the service imports it and unit tests cover it.
 */

import { parseAddress } from "@/lib/gmail/classify";

export interface ReplyThreadMessage {
  id: string;
  /** Raw From header, for example `"Jordan Lee" <jordan@acme.com>`. */
  from: string;
  /** Raw To and Cc headers; they decide who Reply all reaches. */
  to?: string | null;
  cc?: string | null;
  /** Raw Reply-To header; preferred over From when it names an address. */
  replyTo?: string | null;
  /** Raw Auto-Submitted header; anything except `no` is an automatic reply. */
  autoSubmitted?: string | null;
  /** Raw Message-ID header, with angle brackets. */
  messageId: string | null;
  inReplyTo: string | null;
  /** Raw References header (space separated). */
  references: string | null;
  /** True when the message was sent from one of our mailboxes. */
  isOwn: boolean;
}

export interface ReplyPlan {
  /** Lowercased recipient address. */
  to: string;
  /** Exactly one `Re: ` prefix. */
  subject: string;
  /** A single Message-ID, angle brackets preserved. */
  inReplyTo: string | null;
  /** Ordered, de-duplicated, capped at 20 entries. */
  references: string[];
}

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Leading `Re:`, `RE:`, `Fwd:`, or `Fw :`, repeated, case-insensitive. */
const REPLY_PREFIX = /^\s*(?:(?:re|fwd?)\s*:\s*)+/i;

/** Senders that are machines, not the person the reply must reach. */
const NON_HUMAN_FROM =
  /mail delivery subsystem|mailer-daemon|postmaster|no-?reply|do-?not-?reply/i;
const NON_HUMAN_LOCALS = new Set([
  "mailer-daemon",
  "postmaster",
  "no-reply",
  "noreply",
  "donotreply",
  "do-not-reply",
]);

const SUBJECT_MAX = 250;
const REFERENCES_MAX = 20;

function nonBlank(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Strips every leading `Re:` prefix and returns the base subject, or null when
 * nothing is left. `Re: Re: Re: x` → `x`; a blank subject → null.
 */
export function normalizeSubjectForReply(
  subject: string | null | undefined,
): string | null {
  if (typeof subject !== "string") return null;
  return nonBlank(subject.replace(REPLY_PREFIX, ""));
}

/** The stored recipient fallback, lowercased, when it is a bare address. */
export function fallbackReplyRecipient(value: string | null): string | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim().toLowerCase();
  return EMAIL_PATTERN.test(candidate) ? candidate : null;
}

/** A delivery notice or other machine sender is never the reply recipient. */
export function isNonHumanReplySender(
  message: Pick<ReplyThreadMessage, "from">,
): boolean {
  if (NON_HUMAN_FROM.test(message.from)) return true;
  const address = parseAddress(message.from);
  const local = address?.split("@")[0] ?? "";
  return NON_HUMAN_LOCALS.has(local);
}

/** Anything but `Auto-Submitted: no` marks an automatic message. */
export function isAutoReplyMessage(
  message: Pick<ReplyThreadMessage, "autoSubmitted">,
): boolean {
  const auto = (message.autoSubmitted ?? "").trim().toLowerCase();
  return auto !== "" && auto !== "no";
}

export function anchorMessage(
  messages: readonly ReplyThreadMessage[],
): ReplyThreadMessage | null {
  let anchor: ReplyThreadMessage | null = null;
  for (const message of messages) {
    if (typeof message !== "object" || message === null) continue;
    if (message.isOwn !== false) continue;
    if (isNonHumanReplySender(message) || isAutoReplyMessage(message)) continue;
    anchor = message;
  }
  return anchor;
}

function buildReferences(anchor: ReplyThreadMessage | null): string[] {
  if (anchor === null) return [];

  const chain =
    typeof anchor.references === "string"
      ? anchor.references.split(/\s+/).filter((part) => part !== "")
      : [];

  const ownId = nonBlank(anchor.messageId);
  if (ownId !== null) chain.push(ownId);

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const reference of chain) {
    if (seen.has(reference)) continue;
    seen.add(reference);
    unique.push(reference);
  }

  // Keep the newest entries: providers truncate long chains from the front.
  return unique.slice(-REFERENCES_MAX);
}

export function buildReplyPlan(input: {
  messages: ReplyThreadMessage[];
  fallbackTo: string | null;
  fallbackSubject: string | null;
}): ReplyPlan | null {
  const messages = Array.isArray(input?.messages) ? input.messages : [];
  const anchor = anchorMessage(messages);

  let to =
    anchor === null
      ? null
      : (parseAddress(anchor.replyTo) ?? parseAddress(anchor.from));
  if (to === null) to = fallbackReplyRecipient(input?.fallbackTo ?? null);
  if (to === null) return null;

  const base = normalizeSubjectForReply(input?.fallbackSubject ?? null) ?? "";
  const subject = (base === "" ? "Re:" : `Re: ${base}`).slice(0, SUBJECT_MAX);

  const inReplyTo = anchor === null ? null : nonBlank(anchor.messageId);

  return {
    to,
    subject,
    inReplyTo,
    references: buildReferences(anchor),
  };
}
