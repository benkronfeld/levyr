import { describe, expect, it } from "vitest";

import {
  nextValidSendTime,
  startOfZonedDay,
  zonedParts,
  type SendWindow,
} from "./time-window";

const weekdayWindow: SendWindow = {
  timezone: "America/New_York",
  windowDays: [1, 2, 3, 4, 5],
  windowStart: "09:00",
  windowEnd: "17:00",
};

// A `now` before every desired date below, so `desired` drives each case.
const EARLY_NOW = new Date("2026-01-01T00:00:00Z");

function iso(value: string): Date {
  return new Date(value);
}

describe("zonedParts", () => {
  it("returns the local calendar and clock parts", () => {
    expect(zonedParts(iso("2026-11-10T15:00:00Z"), "America/New_York")).toEqual({
      year: 2026,
      month: 11,
      day: 10,
      hour: 10,
      minute: 0,
      second: 0,
      isoWeekday: 2,
    });
  });

  it("uses ISO weekdays with Sunday as 7", () => {
    expect(
      zonedParts(iso("2026-11-08T15:00:00Z"), "America/New_York").isoWeekday,
    ).toBe(7);
    expect(
      zonedParts(iso("2026-11-09T15:00:00Z"), "America/New_York").isoWeekday,
    ).toBe(1);
  });

  it("handles the spring-forward offset change", () => {
    const before = zonedParts(iso("2026-03-08T06:30:00Z"), "America/New_York");
    const after = zonedParts(iso("2026-03-08T07:30:00Z"), "America/New_York");
    expect([before.hour, before.minute]).toEqual([1, 30]);
    expect([after.hour, after.minute]).toEqual([3, 30]);
  });

  it("throws for an unknown timezone", () => {
    expect(() => zonedParts(new Date(), "Not/AZone")).toThrow();
  });
});

describe("nextValidSendTime", () => {
  it("returns a desired time that is inside the window", () => {
    const desired = iso("2026-11-10T15:00:00Z"); // Tuesday 10:00 EST
    expect(nextValidSendTime(desired, weekdayWindow, EARLY_NOW)).toEqual(desired);
  });

  it("jumps forward to the window start when desired is before it", () => {
    const desired = iso("2026-11-10T12:00:00Z"); // Tuesday 07:00 EST
    expect(
      nextValidSendTime(desired, weekdayWindow, EARLY_NOW).toISOString(),
    ).toBe("2026-11-10T14:00:00.000Z");
  });

  it("rolls to the next day when desired is after the window", () => {
    const desired = iso("2026-11-10T23:00:00Z"); // Tuesday 18:00 EST
    expect(
      nextValidSendTime(desired, weekdayWindow, EARLY_NOW).toISOString(),
    ).toBe("2026-11-11T14:00:00.000Z");
  });

  it("leaves room for the review window before the close", () => {
    const desired = iso("2026-11-10T21:59:00Z"); // Tuesday 16:59 EST
    expect(
      nextValidSendTime(desired, weekdayWindow, EARLY_NOW).toISOString(),
    ).toBe("2026-11-10T21:57:00.000Z"); // Tuesday 16:57 EST
  });

  it("pulls a late time back so it can still be claimed that day", () => {
    const now = iso("2026-11-10T21:58:00Z"); // Tuesday 16:58 EST
    expect(nextValidSendTime(now, weekdayWindow, now).toISOString()).toBe(
      "2026-11-10T21:57:00.000Z", // Tuesday 16:57 EST
    );
  });

  it("uses the window start when the window is shorter than the lead", () => {
    const shortWindow: SendWindow = {
      ...weekdayWindow,
      windowStart: "09:00",
      windowEnd: "09:01",
    };
    const desired = iso("2026-11-10T14:00:30Z"); // Tuesday 09:00:30 EST
    expect(
      nextValidSendTime(desired, shortWindow, EARLY_NOW).toISOString(),
    ).toBe("2026-11-10T14:00:00.000Z"); // Tuesday 09:00 EST
  });

  it("treats the window close as end-exclusive", () => {
    const desired = iso("2026-11-10T22:00:00Z"); // exactly Tuesday 17:00 EST
    expect(
      nextValidSendTime(desired, weekdayWindow, EARLY_NOW).toISOString(),
    ).toBe("2026-11-11T14:00:00.000Z");
  });

  it("rolls a Friday-evening desired time over the weekend", () => {
    const desired = iso("2026-11-13T22:30:00Z"); // Friday 17:30 EST
    expect(
      nextValidSendTime(desired, weekdayWindow, EARLY_NOW).toISOString(),
    ).toBe("2026-11-16T14:00:00.000Z"); // Monday 09:00 EST
  });

  it("is DST-safe across spring forward", () => {
    const desired = iso("2026-03-07T23:00:00Z"); // Saturday 18:00 EST
    expect(
      nextValidSendTime(desired, weekdayWindow, EARLY_NOW).toISOString(),
    ).toBe("2026-03-09T13:00:00.000Z"); // Monday 09:00 EDT
  });

  it("is DST-safe across fall back", () => {
    const desired = iso("2026-10-31T22:00:00Z"); // Saturday 18:00 EDT
    expect(
      nextValidSendTime(desired, weekdayWindow, EARLY_NOW).toISOString(),
    ).toBe("2026-11-02T14:00:00.000Z"); // Monday 09:00 EST
  });

  it("returns the desired instant for a zero-day follow-up", () => {
    const desired = iso("2026-11-10T16:00:00Z"); // Tuesday 11:00 EST
    expect(nextValidSendTime(desired, weekdayWindow, desired)).toEqual(desired);
  });

  it("never schedules before now when desired is in the past", () => {
    const desired = iso("2026-11-10T14:00:00Z"); // Tuesday 09:00 EST
    const now = iso("2026-11-10T16:00:00Z"); // Tuesday 11:00 EST
    expect(nextValidSendTime(desired, weekdayWindow, now)).toEqual(now);
  });

  it("schedules a weekend when the window allows it", () => {
    const everyDay: SendWindow = {
      ...weekdayWindow,
      windowDays: [1, 2, 3, 4, 5, 6, 7],
    };
    const desired = iso("2026-11-13T22:30:00Z"); // Friday 17:30 EST
    expect(
      nextValidSendTime(desired, everyDay, EARLY_NOW).toISOString(),
    ).toBe("2026-11-14T14:00:00.000Z"); // Saturday 09:00 EST
  });

  it("honors a weekend-only window", () => {
    const sundayOnly: SendWindow = { ...weekdayWindow, windowDays: [7] };
    const desired = iso("2026-11-14T22:30:00Z"); // Saturday 17:30 EST
    expect(
      nextValidSendTime(desired, sundayOnly, EARLY_NOW).toISOString(),
    ).toBe("2026-11-15T14:00:00.000Z"); // Sunday 09:00 EST
  });

  it("supports a time-of-day with seconds", () => {
    const window: SendWindow = { ...weekdayWindow, windowStart: "09:30:45" };
    const desired = iso("2026-11-10T12:00:00Z"); // Tuesday 07:00 EST
    expect(
      nextValidSendTime(desired, window, EARLY_NOW).toISOString(),
    ).toBe("2026-11-10T14:30:45.000Z");
  });

  it("falls back to every day for an empty day list", () => {
    const noDays: SendWindow = { ...weekdayWindow, windowDays: [] };
    expect(
      nextValidSendTime(
        iso("2026-11-14T22:30:00Z"), // Saturday 17:30 EST
        noDays,
        EARLY_NOW,
      ).toISOString(),
    ).toBe("2026-11-15T14:00:00.000Z"); // Sunday 09:00 EST
  });

  it("rejects an inverted or invalid window", () => {
    expect(() =>
      nextValidSendTime(
        iso("2026-11-10T15:00:00Z"),
        { ...weekdayWindow, windowStart: "17:00", windowEnd: "09:00" },
        EARLY_NOW,
      ),
    ).toThrow(/before its end/);

    expect(() =>
      nextValidSendTime(
        iso("2026-11-10T15:00:00Z"),
        { ...weekdayWindow, windowStart: "9am" },
        EARLY_NOW,
      ),
    ).toThrow(/Invalid time of day/);
  });
});

describe("startOfZonedDay", () => {
  it("returns local midnight, on the local date rather than the UTC date", () => {
    expect(
      startOfZonedDay(iso("2026-11-10T03:00:00Z"), "America/New_York"),
    ).toEqual(iso("2026-11-09T05:00:00Z"));
  });

  it("uses the offset in force at midnight on a DST change day", () => {
    // Clocks go back at 2:00 on 2026-11-01, so midnight is still UTC-4.
    expect(
      startOfZonedDay(iso("2026-11-01T18:00:00Z"), "America/New_York"),
    ).toEqual(iso("2026-11-01T04:00:00Z"));
  });
});
