import type { HistoryRecord } from "./types";

export interface HistorySlice {
  records: HistoryRecord[];
  /** Id of the last selected history record, or null when none carries one. */
  nextHistoryId: string | null;
  /** True when records remain beyond this slice. */
  truncated: boolean;
  messageCount: number;
}

/**
 * Select whole history records up to `maxMessages`.
 *
 * Records are never split: advancing the cursor past a partially processed
 * record would skip its remaining messages. If a single record exceeds the
 * cap, it is processed whole. `nextHistoryId` is the last selected record that
 * carries an id, so the next poll can resume after it without replaying the
 * same first batch.
 */
export function sliceHistoryRecords(
  records: readonly HistoryRecord[],
  maxMessages: number,
): HistorySlice {
  const selected: HistoryRecord[] = [];
  let messageCount = 0;
  let nextHistoryId: string | null = null;

  for (const record of records) {
    if (messageCount >= maxMessages) {
      return {
        records: selected,
        nextHistoryId,
        truncated: true,
        messageCount,
      };
    }

    selected.push(record);
    messageCount += record.messages.length;
    if (record.id !== null) {
      nextHistoryId = record.id;
    }
  }

  return {
    records: selected,
    nextHistoryId,
    truncated: false,
    messageCount,
  };
}
