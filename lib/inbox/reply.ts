/**
 * Pure reply-threading planner for the M6 Inbox.
 *
 * A reply goes to the person who last wrote in the thread, so the plan is
 * anchored on the last inbound message (never one of our own). That anchor
 * supplies the recipient, the `In-Reply-To` Message-ID, and the tail of the
 * `References` chain, so the reply lands in the same Gmail conversation.
 *
 * Rules, in order:
 *   - The anchor is the last message whose `isOwn` is false, in array order.
 *     Own messages after it change nothing.
 *   - `to` = the anchor's parsed From address; when the anchor is missing or
 *     unparseable, the stored message recipient (`fallbackTo`) is used if it
 *     is a bare email address. Otherwise there is no plan.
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

/** Leading `Re:`, `RE:`, or `Re :`, repeated, case-insensitive. */
const REPLY_PREFIX = /^\s*(?:re\s*:\s*)+/i;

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

function fallbackRecipient(value: string | null): string | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim().toLowerCase();
  return EMAIL_PATTERN.test(candidate) ? candidate : null;
}

function anchorMessage(
  messages: readonly ReplyThreadMessage[],
): ReplyThreadMessage | null {
  let anchor: ReplyThreadMessage | null = null;
  for (const message of messages) {
    if (typeof message !== "object" || message === null) continue;
    if (message.isOwn === false) anchor = message;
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

  let to = anchor === null ? null : parseAddress(anchor.from);
  if (to === null) to = fallbackRecipient(input?.fallbackTo ?? null);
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
