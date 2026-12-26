import "server-only";

/**
 * Gmail replaces the `Message-ID` we put on a sent message with its own
 * `@mail.gmail.com` one, so a `rfc822msgid:` search for ours finds nothing.
 * These helpers read the real id after a send, and find a send whose response
 * was lost by what Gmail does keep: who, what subject, and when.
 */

import { getMessageMetadata, listRecentMessageIds } from "@/lib/gmail/client";
import type { GmailMessageRef } from "@/lib/gmail/types";

/** A send happens right after its claim; anything outside this is another email. */
const EARLY_MS = 60_000;
const LATE_MS = 10 * 60_000;
const CANDIDATES = 10;

/** The `Message-ID` Gmail gave a sent message, or null. Never throws. */
export async function readSentMessageId(
  accessToken: string,
  gmailMessageId: string,
): Promise<string | null> {
  try {
    const message = await getMessageMetadata(accessToken, gmailMessageId);
    return message.headers["message-id"]?.trim() || null;
  } catch (error) {
    console.error("sent message id lookup failed:", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

/** Decodes the UTF-8 encoded words our own subjects use. */
function decodeSubject(value: string): string {
  return value
    .replace(/\r?\n(?=[ \t])/g, "")
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?utf-8\?b\?([^?]*)\?=/gi, (_, data: string) => Buffer.from(data, "base64").toString("utf8"))
    .trim();
}

/**
 * The message we sent (in Sent, or since moved to Trash) to this address, with this subject, sent around `around`.
 * Throws on a Gmail error, so a failed lookup is never read as "not sent".
 */
export async function findSentMessage(
  accessToken: string,
  input: { to: string; subject: string; around: Date; exclude?: ReadonlySet<string> },
): Promise<GmailMessageRef | null> {
  const to = input.to.trim().toLowerCase();
  const from = input.around.getTime() - EARLY_MS;
  const until = input.around.getTime() + LATE_MS;
  // Quotes and spaces would change the search, and no stored address has them.
  if (!/^[^\s"()]+@[^\s"()]+$/.test(to) || Number.isNaN(from)) return null;

  const refs = await listRecentMessageIds(
    accessToken,
    `in:anywhere from:me -in:drafts to:${to} after:${Math.floor(from / 1000)}`,
    CANDIDATES,
  );
  for (const ref of refs) {
    if (input.exclude?.has(ref.id)) continue;
    const message = await getMessageMetadata(accessToken, ref.id);
    const sentAt = Number(message.internalDate);
    if (
      !message.labelIds?.includes("DRAFT") &&
      sentAt >= from &&
      sentAt <= until &&
      (message.headers.to ?? "").toLowerCase().includes(to) &&
      decodeSubject(message.headers.subject ?? "") === input.subject.trim()
    ) {
      return { id: message.id, threadId: message.threadId };
    }
  }
  return null;
}
