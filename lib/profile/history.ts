/**
 * Pure conversation history for the profile popups: merges what the database
 * recorded as sent with the messages read from Gmail. Client-safe.
 */

import { emailHtmlToText } from "@/lib/email/text";
import { stripQuotedReplyHtml, stripQuotedReplyText } from "@/lib/inbox/quoted-reply";

import { fallbackSummary } from "./summary";
import type { ConversationEntry } from "./types";

/** A sent sequence email. */
export interface SentEmail {
  id: string;
  contact_id: string;
  contact_name: string;
  sequence_name: string | null;
  thread_id: string | null;
  gmail_message_id: string | null;
  rfc822_message_id: string | null;
  subject: string;
  text: string;
  at: string;
}

/** An answer the owner sent from the Inbox. */
export interface SentAnswer {
  id: string;
  thread_id: string;
  gmail_message_id: string | null;
  rfc822_message_id: string | null;
  text: string;
  at: string;
}

/** A message of a Gmail thread. */
export interface ThreadEmail {
  id: string;
  thread_id: string;
  rfc822_message_id: string | null;
  subject: string;
  text: string;
  /** ISO timestamp, or "" when the message carries no usable date. */
  at: string;
  /** Sent by one of the owner's mailboxes. */
  own: boolean;
  /** A bounce notice or other machine sender. */
  machine: boolean;
}

/** A thread that could be read for inbound replies. */
export interface ThreadCandidate {
  thread_id: string;
  /** A reply was detected, or the owner answered in it. */
  replied: boolean;
  /** ISO timestamp of the latest recorded activity. */
  last_at: string;
}

/**
 * The threads worth reading, up to `limit`: replied ones first, then the most
 * recently active. `missed_replies` is true when a thread known to hold a
 * reply did not fit.
 */
export function selectThreads<T extends ThreadCandidate>(
  candidates: readonly T[],
  limit: number,
): { read: T[]; missed_replies: boolean } {
  const ranked = [...candidates].sort(
    (a, b) =>
      Number(b.replied) - Number(a.replied) ||
      Date.parse(b.last_at) - Date.parse(a.last_at),
  );
  return {
    read: ranked.slice(0, limit),
    missed_replies: ranked.slice(limit).some((thread) => thread.replied),
  };
}

/** What the sender of an inbound message wrote, as plain text. */
export function inboundText(bodies: {
  text: string | null;
  html: string | null;
}): string {
  if (bodies.text !== null) return stripQuotedReplyText(bodies.text).trim();
  if (bodies.html === null) return "";

  const visible = bodies.html.replace(
    /<(head|style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    "",
  );
  return emailHtmlToText(stripQuotedReplyHtml(visible));
}

function messageIdKey(value: string | null): string {
  return (value ?? "").replace(/[<>]/g, "").trim();
}

/**
 * One timeline, oldest first. Outbound entries come only from the database;
 * a Gmail message contributes only when someone else sent it, so the owner's
 * own messages in a thread are never listed twice.
 */
export function mergeHistory(
  sent: readonly SentEmail[],
  answers: readonly SentAnswer[],
  threadEmails: readonly ThreadEmail[],
): ConversationEntry[] {
  const ordered = [...sent].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  /** The first email sent in each thread names its contact and subject. */
  const threads = new Map<string, SentEmail>();
  for (const email of ordered) {
    if (email.thread_id !== null && !threads.has(email.thread_id)) {
      threads.set(email.thread_id, email);
    }
  }

  const entries: ConversationEntry[] = ordered.map((email) => ({
    id: email.id,
    direction: "outbound",
    kind: "sequence",
    contact_id: email.contact_id,
    contact_name: email.contact_name,
    subject: email.subject,
    text: email.text,
    summary: fallbackSummary(email.subject),
    at: email.at,
    sequence_name: email.sequence_name,
  }));

  for (const answer of answers) {
    const thread = threads.get(answer.thread_id);
    if (thread === undefined) continue;
    entries.push({
      id: answer.id,
      direction: "outbound",
      kind: "reply",
      contact_id: thread.contact_id,
      contact_name: thread.contact_name,
      subject: `Re: ${thread.subject.replace(/^(re:\s*)+/i, "")}`,
      text: answer.text,
      summary: fallbackSummary(thread.subject),
      at: answer.at,
      sequence_name: thread.sequence_name,
    });
  }

  const records = [...sent, ...answers];
  const ownIds = new Set(records.map((row) => row.gmail_message_id));
  const ownMessageIds = new Set(
    records.map((row) => messageIdKey(row.rfc822_message_id)).filter(Boolean),
  );
  const seen = new Set<string>();

  for (const email of threadEmails) {
    const thread = threads.get(email.thread_id);
    if (thread === undefined || email.own || email.machine) continue;
    if (ownIds.has(email.id) || seen.has(email.id)) continue;
    if (ownMessageIds.has(messageIdKey(email.rfc822_message_id))) continue;
    seen.add(email.id);
    entries.push({
      id: email.id,
      direction: "inbound",
      kind: "reply",
      contact_id: thread.contact_id,
      contact_name: thread.contact_name,
      subject: email.subject,
      text: email.text,
      summary: fallbackSummary(email.subject),
      // An undated reply sits right after the email it answers.
      at: email.at || thread.at,
      sequence_name: thread.sequence_name,
    });
  }

  return entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
