import { describe, expect, it } from "vitest";

import { formatMessageDate, formatRelativeTime } from "./relative-time";

const NOW = Date.parse("2026-11-19T12:00:00.000Z");
const NEW_YORK = "America/New_York";

function iso(offsetMs: number): string {
  return new Date(NOW - offsetMs).toISOString();
}

describe("formatRelativeTime", () => {
  it("returns the empty label for an unparseable value", () => {
    expect(formatRelativeTime("not-a-date", NOW, NEW_YORK)).toBe("—");
    expect(formatRelativeTime("", NOW, NEW_YORK, "unknown")).toBe("unknown");
  });

  it("reads as just now under a minute", () => {
    expect(formatRelativeTime(iso(0), NOW, NEW_YORK)).toBe("just now");
    expect(formatRelativeTime(iso(59_000), NOW, NEW_YORK)).toBe("just now");
  });

  it("counts minutes up to an hour", () => {
    expect(formatRelativeTime(iso(60_000), NOW, NEW_YORK)).toBe("1m ago");
    expect(formatRelativeTime(iso(59 * 60_000), NOW, NEW_YORK)).toBe(
      "59m ago",
    );
  });

  it("counts hours up to a day", () => {
    expect(formatRelativeTime(iso(3_600_000), NOW, NEW_YORK)).toBe("1h ago");
    expect(formatRelativeTime(iso(23 * 3_600_000), NOW, NEW_YORK)).toBe(
      "23h ago",
    );
  });

  it("counts days up to a week", () => {
    expect(formatRelativeTime(iso(86_400_000), NOW, NEW_YORK)).toBe("1d ago");
    expect(formatRelativeTime(iso(6 * 86_400_000), NOW, NEW_YORK)).toBe(
      "6d ago",
    );
  });

  it("switches to an absolute date in the owner's timezone", () => {
    expect(formatRelativeTime(iso(7 * 86_400_000), NOW, NEW_YORK)).toBe(
      "Nov 12",
    );
    expect(
      formatRelativeTime("2025-03-04T00:00:00.000Z", NOW, NEW_YORK),
    ).toBe("Mar 3, 2025");
  });

  it("uses the timezone's calendar date near midnight", () => {
    // 02:00 UTC is still the previous evening in New York.
    expect(
      formatRelativeTime("2026-11-12T02:00:00.000Z", NOW, NEW_YORK),
    ).toBe("Nov 11");
  });

  it("treats a future timestamp as just now rather than a negative age", () => {
    expect(formatRelativeTime("2026-11-19T12:00:30.000Z", NOW, NEW_YORK)).toBe(
      "just now",
    );
  });

  it("falls back to UTC for an invalid timezone", () => {
    expect(formatRelativeTime(iso(7 * 86_400_000), NOW, "Not/AZone")).toBe(
      "Nov 12",
    );
  });
});

describe("formatMessageDate", () => {
  it("formats a timestamp in the owner's timezone", () => {
    expect(formatMessageDate("2026-12-02T16:32:00.000Z", NEW_YORK)).toBe(
      "Dec 2, 2026, 11:32 AM",
    );
  });

  it("keeps UTC when the setting is UTC", () => {
    expect(formatMessageDate("2026-11-19T15:04:00.000Z", "UTC")).toBe(
      "Nov 19, 2026, 3:04 PM",
    );
  });

  it("returns the empty label for an unparseable value", () => {
    expect(formatMessageDate("nope", NEW_YORK)).toBe("—");
    expect(formatMessageDate("nope", NEW_YORK, "unknown")).toBe("unknown");
  });
});
