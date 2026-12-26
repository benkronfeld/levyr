/** M17: timezone and DST boundaries for send windows, weekdays and daily caps. */
import { describe, expect, it } from "vitest";

import {
  nextValidSendTime,
  startOfZonedDay,
  zonedParts,
  type SendWindow,
} from "./time-window";

const HOUR = 3_600_000;
const EARLY = new Date("2025-01-01T00:00:00Z");

const office = (timezone: string): SendWindow => ({
  timezone,
  windowDays: [1, 2, 3, 4, 5],
  windowStart: "09:00",
  windowEnd: "17:00",
});

describe("send window across DST changes", () => {
  it.each([
    ["America/New_York", "2026-03-06"],
    ["America/New_York", "2026-10-30"],
    ["Europe/London", "2026-03-27"],
    ["Europe/London", "2026-10-23"],
    ["Australia/Sydney", "2026-04-03"],
    ["Australia/Sydney", "2026-10-02"],
    ["Asia/Kolkata", "2026-03-06"],
  ])("%s around %s always lands inside the window", (timezone, from) => {
    const window = office(timezone);
    const begin = Date.parse(`${from}T00:00:00Z`);

    for (let step = 0; step < 5 * 24 * 4; step += 1) {
      const desired = new Date(begin + step * (HOUR / 4));
      const at = nextValidSendTime(desired, window, EARLY);
      const local = zonedParts(at, timezone);
      expect(local.isoWeekday).toBeLessThanOrEqual(5);
      expect(local.hour).toBeGreaterThanOrEqual(9);
      expect(local.hour).toBeLessThan(17);
    }
  });

  it("handles a window inside the repeated fall-back hour", () => {
    const window: SendWindow = {
      timezone: "America/New_York",
      windowDays: [7],
      windowStart: "01:00",
      windowEnd: "02:00",
    };
    // The second 01:30 (EST) on 2026-11-01.
    const desired = new Date("2026-11-01T06:30:00Z");

    expect(nextValidSendTime(desired, window, EARLY)).toEqual(desired);
  });
});

describe("weekdays follow the sequence timezone", () => {
  // Friday 12:00 UTC is Friday in New York and Saturday in Auckland at 23:00+.
  const instant = new Date("2026-11-13T12:00:00Z");

  it("reads a different weekday in different zones", () => {
    expect(zonedParts(instant, "America/New_York").isoWeekday).toBe(5);
    expect(zonedParts(instant, "Pacific/Auckland").isoWeekday).toBe(6);
  });

  it("sends now in one zone and rolls to Monday in another", () => {
    expect(nextValidSendTime(instant, office("Europe/London"), EARLY)).toEqual(instant);
    expect(
      nextValidSendTime(instant, office("Pacific/Auckland"), EARLY).toISOString(),
    ).toBe("2026-11-15T20:00:00.000Z"); // Monday 09:00 NZDT
  });
});

describe("the daily-cap day", () => {
  it.each([
    ["America/New_York", "2026-03-08", 23],
    ["America/New_York", "2026-11-01", 25],
    ["Europe/London", "2026-03-29", 23],
    ["Australia/Sydney", "2026-04-05", 25],
    ["Asia/Kolkata", "2026-03-08", 24],
  ])("%s %s is %i hours long", (timezone, date, hours) => {
    const noon = Date.parse(`${date}T12:00:00Z`);
    const today = startOfZonedDay(new Date(noon), timezone);
    const tomorrow = startOfZonedDay(new Date(noon + 24 * HOUR), timezone);

    expect((tomorrow.getTime() - today.getTime()) / HOUR).toBe(hours);
  });

  it.each([
    ["America/Havana", "2026-03-08"],
    ["America/Santiago", "2026-09-06"],
    ["Atlantic/Azores", "2026-03-29"],
  ])("%s %s starts on that date", (timezone, date) => {
    const start = startOfZonedDay(new Date(`${date}T12:00:00Z`), timezone);

    expect(zonedParts(start, timezone).day).toBe(Number(date.slice(8)));
  });
});
