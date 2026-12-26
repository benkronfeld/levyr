import "server-only";

import { GmailApiError, isInvalidGrant } from "@/lib/gmail/errors";

import { recordAppError } from "./record";

/** A short machine code for a caught error. Never includes its message. */
export function errorCode(error: unknown): string {
  if (isInvalidGrant(error)) return "invalid_grant";
  if (error instanceof GmailApiError) return `gmail_${error.status}`;
  const name = error instanceof Error ? error.name : "";
  return /^[A-Za-z]{1,60}$/.test(name) ? name : "unknown";
}

export const MAILBOX_PAUSED_PREFIX = "mailbox:paused:";

/** Shared by every path that records or resolves a paused mailbox. */
export const mailboxPausedKey = (mailboxId: string): string =>
  `${MAILBOX_PAUSED_PREFIX}${mailboxId}`;

/** One row per mailbox, however many paths notice the pause. */
export async function recordMailboxPaused(mailboxId: string): Promise<void> {
  await recordAppError({
    scope: "mailbox",
    code: "mailbox_paused",
    message: "A mailbox was paused because its Google access failed.",
    context: { mailboxId },
    dedupeKey: mailboxPausedKey(mailboxId),
  });
}
