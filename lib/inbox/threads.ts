/**
 * Collapses a newest-first reply list to one row per Gmail thread. The first
 * row seen for a thread is its latest reply; older replies in the same
 * conversation (including ones from a CC'd third party) are dropped, so the
 * Inbox shows one entry per conversation.
 */
export function latestReplyPerThread<T extends { threadId: string }>(
  replies: readonly T[],
): T[] {
  const seen = new Set<string>();
  const rows: T[] = [];

  for (const reply of replies) {
    if (seen.has(reply.threadId)) continue;
    seen.add(reply.threadId);
    rows.push(reply);
  }

  return rows;
}

/** The thread's newest message: their latest reply or the owner's answer. */
export function latestActivityAt(row: {
  occurredAt: string;
  lastSentAt?: string;
}): string {
  return row.lastSentAt !== undefined &&
    Date.parse(row.lastSentAt) > Date.parse(row.occurredAt)
    ? row.lastSentAt
    : row.occurredAt;
}

/**
 * Conversations with the newest message first, counting the owner's own
 * replies. `sentAt` holds the latest one per thread id.
 */
export function orderByLatestActivity<
  Row extends { threadId: string; occurredAt: string; lastSentAt?: string },
>(rows: readonly Row[], sentAt: ReadonlyMap<string, string>): Row[] {
  return rows
    .map((row) => {
      const sent = sentAt.get(row.threadId);
      return sent !== undefined &&
        (row.lastSentAt === undefined ||
          Date.parse(sent) > Date.parse(row.lastSentAt))
        ? { ...row, lastSentAt: sent }
        : row;
    })
    .sort(
      (a, b) =>
        Date.parse(latestActivityAt(b)) - Date.parse(latestActivityAt(a)),
    );
}
