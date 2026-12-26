import { describe, expect, it } from "vitest";

import {
  bucketStartOf,
  dashboardPeriod,
  startOfCivilDay,
} from "@/lib/dashboard/period";

const NY = "America/New_York";

describe("dashboardPeriod", () => {
  it("returns the past 7 days, today last, in the Settings zone", () => {
    // 03:00 UTC on the 1st is still the previous evening in New York.
    const period = dashboardPeriod("week", new Date("2026-01-01T03:00:00Z"), NY);

    expect(period.today).toBe("2025-12-31");
    expect(period.bucketStarts).toHaveLength(7);
    expect(period.bucketStarts[0]).toBe("2025-12-25");
    expect(period.bucketStarts[6]).toBe("2025-12-31");
    expect(period.since.toISOString()).toBe("2025-12-25T05:00:00.000Z");
  });

  it("returns the past 30 days, across a year end", () => {
    const period = dashboardPeriod("month", new Date("2027-01-03T12:00:00Z"), NY);

    expect(period.bucketStarts).toHaveLength(30);
    expect(period.bucketStarts[0]).toBe("2026-12-05");
    expect(period.bucketStarts[29]).toBe("2027-01-03");
  });

  it("returns 12 months from the first of a month, even from a 31st", () => {
    const period = dashboardPeriod("year", new Date("2026-03-31T12:00:00Z"), NY);

    expect(period.bucketStarts).toHaveLength(12);
    expect(period.bucketStarts.slice(0, 2)).toEqual([
      "2025-04-01",
      "2025-05-01",
    ]);
    expect(period.bucketStarts.slice(-2)).toEqual(["2026-02-01", "2026-03-01"]);
    expect(period.since.toISOString()).toBe("2025-04-01T04:00:00.000Z");
  });

  it("changes day and month at local midnight", () => {
    expect(bucketStartOf("week", new Date("2026-04-01T03:59:59Z"), NY)).toBe(
      "2026-03-31",
    );
    expect(bucketStartOf("year", new Date("2026-04-01T03:59:59Z"), NY)).toBe(
      "2026-03-01",
    );
    expect(bucketStartOf("year", new Date("2026-04-01T04:00:00Z"), NY)).toBe(
      "2026-04-01",
    );
  });

  it("uses the offset in force on each side of a DST change", () => {
    const spring = dashboardPeriod("week", new Date("2026-03-09T12:00:00Z"), NY);
    expect(spring.since.toISOString()).toBe("2026-03-03T05:00:00.000Z");
    expect(spring.bucketStarts.slice(-3)).toEqual([
      "2026-03-07",
      "2026-03-08",
      "2026-03-09",
    ]);

    const autumn = dashboardPeriod("week", new Date("2026-11-02T12:00:00Z"), NY);
    expect(autumn.since.toISOString()).toBe("2026-10-27T04:00:00.000Z");
    expect(autumn.bucketStarts.slice(-2)).toEqual(["2026-11-01", "2026-11-02"]);
  });
});

describe("startOfCivilDay", () => {
  it("handles zones more than twelve hours ahead", () => {
    expect(
      startOfCivilDay("2026-01-15", "Pacific/Kiritimati").toISOString(),
    ).toBe("2026-01-14T10:00:00.000Z");
  });

  it("starts an hour later when DST skips midnight", () => {
    // Chile jumps from 00:00 to 01:00 on 6 September 2026.
    expect(
      startOfCivilDay("2026-09-06", "America/Santiago").toISOString(),
    ).toBe("2026-09-06T04:00:00.000Z");
  });
});
