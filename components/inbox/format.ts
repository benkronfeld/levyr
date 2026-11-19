/**
 * Client-safe formatting helpers for the Inbox reply list. Kept separate from
 * `lib/format/relative-time.ts` because these only shape display strings from
 * `InboxReplyRow` values and are not shared with the server.
 */

import type { InboxReplyRow } from "@/lib/inbox/types";

/** The lead's name, then their email, then a neutral fallback. */
export function displayName(reply: InboxReplyRow): string {
  const name = reply.senderName?.trim();
  if (name !== undefined && name.length > 0) return name;

  const email = reply.senderEmail.trim();
  return email.length > 0 ? email : "Unknown sender";
}
