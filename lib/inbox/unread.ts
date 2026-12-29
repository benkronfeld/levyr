/**
 * Inbox unread rules. Kept pure and client-safe so the server list and the
 * nav badge share one definition.
 */

/**
 * Whether a reply arrived after the owner last opened its thread. A thread
 * with no recorded open is unread; a reply dated exactly at the open time is
 * read. Malformed timestamps never throw: an unusable reply time is treated as
 * read, while an unusable open time keeps the reply unread.
 */
export function isReplyUnread(
  occurredAt: string,
  readAt: string | null,
): boolean {
  const occurred = Date.parse(occurredAt);
  if (Number.isNaN(occurred)) return false;
  if (readAt === null) return true;

  const read = Date.parse(readAt);
  if (Number.isNaN(read)) return true;
  return occurred > read;
}

/** Whether a deleted conversation stays hidden: no reply since it was deleted. */
export function isThreadHidden(
  occurredAt: string,
  hiddenAt: string | null | undefined,
): boolean {
  return hiddenAt != null && !isReplyUnread(occurredAt, hiddenAt);
}
