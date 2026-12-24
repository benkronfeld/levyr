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
