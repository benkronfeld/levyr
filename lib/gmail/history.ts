import { GmailApiError } from "./errors";
import type { GmailMessageRef, HistoryListPage } from "./types";

/**
 * Google accepts a history ID for only a limited window. An expired or
 * unknown ID is reported as HTTP 404 / `notFound`; occasional API versions
 * return `invalidArgument` with `startHistoryId` in the message instead.
 * Callers use this to fall back to a full recent-thread sync.
 */
export function isExpiredHistoryError(error: unknown): boolean {
  if (!(error instanceof GmailApiError)) {
    return false;
  }

  if (error.status === 404) {
    return true;
  }

  const reason = error.reason ?? "";
  const message = error.message;
  const mentionsStartHistoryId = /startHistoryId/i.test(`${reason} ${message}`);
  if (!mentionsStartHistoryId) {
    return false;
  }

  // "Invalid startHistoryId", "startHistoryId is too old", "not found", etc.
  return /invalid|expired|too old|stale|not ?found|not available|unknown/i.test(
    `${reason} ${message}`,
  );
}

/** Flatten pages of added messages, keeping the first occurrence of each id. */
export function dedupeAddedMessages(
  pages: HistoryListPage[],
): GmailMessageRef[] {
  const seen = new Set<string>();
  const messages: GmailMessageRef[] = [];

  for (const page of pages) {
    for (const message of page.messages) {
      if (!message || seen.has(message.id)) continue;
      seen.add(message.id);
      messages.push(message);
    }
  }

  return messages;
}
