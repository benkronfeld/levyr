import { describe, expect, it } from "vitest";

import { isReplyUnread } from "./unread";

describe("isReplyUnread", () => {
  it("is unread when the thread was never opened", () => {
    expect(isReplyUnread("2026-12-02T12:00:00.000Z", null)).toBe(true);
  });

  it("is unread when the reply arrived after the last open", () => {
    expect(
      isReplyUnread("2026-12-02T12:00:01.000Z", "2026-12-02T12:00:00.000Z"),
    ).toBe(true);
  });

  it("is read once the thread was opened at or after the reply", () => {
    expect(
      isReplyUnread("2026-12-02T12:00:00.000Z", "2026-12-02T12:00:00.000Z"),
    ).toBe(false);
    expect(
      isReplyUnread("2026-12-02T11:59:59.000Z", "2026-12-02T12:00:00.000Z"),
    ).toBe(false);
  });

  it("compares timestamps, not their string form", () => {
    expect(
      isReplyUnread("2026-12-02T12:00:00.5Z", "2026-12-02T12:00:00.45Z"),
    ).toBe(true);
  });

  it("treats an unusable reply time as read", () => {
    expect(isReplyUnread("not-a-date", null)).toBe(false);
  });

  it("treats an unusable open time as unread", () => {
    expect(isReplyUnread("2026-12-02T12:00:00.000Z", "not-a-date")).toBe(true);
  });
});
