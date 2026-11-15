import { describe, expect, it } from "vitest";

import { sliceHistoryRecords } from "./history-slice";
import type { HistoryRecord } from "./types";

function record(id: string | null, messageIds: string[]): HistoryRecord {
  return {
    id,
    messages: messageIds.map((messageId) => ({
      id: messageId,
      threadId: `thread-${messageId}`,
    })),
  };
}

describe("sliceHistoryRecords", () => {
  it("selects every record when the cap is not reached", () => {
    const slice = sliceHistoryRecords(
      [record("1", ["a"]), record("2", ["b"])],
      10,
    );

    expect(slice.records.map((item) => item.id)).toEqual(["1", "2"]);
    expect(slice.nextHistoryId).toBe("2");
    expect(slice.truncated).toBe(false);
    expect(slice.messageCount).toBe(2);
  });

  it("stops at a record boundary and advances to the last selected record", () => {
    const slice = sliceHistoryRecords(
      [record("1", ["a"]), record("2", ["b"]), record("3", ["c"])],
      2,
    );

    expect(slice.records.map((item) => item.id)).toEqual(["1", "2"]);
    expect(slice.nextHistoryId).toBe("2");
    expect(slice.truncated).toBe(true);
    expect(slice.messageCount).toBe(2);
  });

  it("never splits a record that exceeds the cap", () => {
    const slice = sliceHistoryRecords(
      [record("1", ["a", "b", "c"]), record("2", ["d"])],
      2,
    );

    expect(slice.records.map((item) => item.id)).toEqual(["1"]);
    expect(slice.nextHistoryId).toBe("1");
    expect(slice.messageCount).toBe(3);
    expect(slice.truncated).toBe(true);
  });

  it("keeps advancing through records that carry no messages", () => {
    const slice = sliceHistoryRecords([record("1", []), record("2", [])], 1);

    expect(slice.records.map((item) => item.id)).toEqual(["1", "2"]);
    expect(slice.nextHistoryId).toBe("2");
    expect(slice.truncated).toBe(false);
    expect(slice.messageCount).toBe(0);
  });

  it("returns a null cursor when no record carries an id", () => {
    const slice = sliceHistoryRecords([record(null, ["a"])], 10);

    expect(slice.records).toHaveLength(1);
    expect(slice.nextHistoryId).toBeNull();
    expect(slice.truncated).toBe(false);
  });
});
