import { describe, expect, it } from "vitest";

import { formatMessageDate, formatRelativeTime } from "./relative-time";

const NOW = Date.parse("2026-11-19T12:00:00.000Z");

function iso(offsetMs: number): string {
  return new Date(NOW - offsetMs).toISOString();
}

describe("formatRelativeTime", () => {
  it("returns the empty label for an unparseable value", () => {
    expect(formatRelativeTime("not-a-date", NOW)).toBe("—");
    expect(formatRelativeTime("", NOW, "unknown")).toBe("unknown");
  });

  it("reads as just now under a minute", () => {
    expect(formatRelativeTime(iso(0), NOW)).toBe("just now");
    expect(formatRelativeTime(iso(59_000), NOW)).toBe("just now");
  });

  it("counts minutes up to an hour", () => {
    expect(formatRelativeTime(iso(60_000), NOW)).toBe("1m ago");
    expect(formatRelativeTime(iso(59 * 60_000), NOW)).toBe("59m ago");
  });

  it("counts hours up to a day", () => {
    expect(formatRelativeTime(iso(3_600_000), NOW)).toBe("1h ago");
    expect(formatRelativeTime(iso(23 * 3_600_000), NOW)).toBe("23h ago");
  });

  it("counts days up to a week", () => {
    expect(formatRelativeTime(iso(86_400_000), NOW)).toBe("1d ago");
    expect(formatRelativeTime(iso(6 * 86_400_000), NOW)).toBe("6d ago");
  });

  it("switches to an absolute date after a week", () => {
    expect(formatRelativeTime(iso(7 * 86_400_000), NOW)).toBe("Nov 12");
    expect(formatRelativeTime("2025-03-04T00:00:00.000Z", NOW)).toBe(
      "Mar 4, 2025",
    );
  });

  it("treats a future timestamp as just now rather than a negative age", () => {
    expect(formatRelativeTime("2026-11-19T12:00:30.000Z", NOW)).toBe("just now");
  });
});

describe("formatMessageDate", () => {
  it("formats a timestamp in UTC", () => {
    expect(formatMessageDate("2026-11-19T15:04:00.000Z")).toBe(
      "Nov 19, 2026, 3:04 PM",
    );
  });

  it("returns the empty label for an unparseable value", () => {
    expect(formatMessageDate("nope")).toBe("—");
    expect(formatMessageDate("nope", "unknown")).toBe("unknown");
  });
});
