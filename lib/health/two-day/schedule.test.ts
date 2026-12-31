import { describe, expect, it } from "vitest";

import { isDue, isStale, nextDueAt } from "./schedule";

const last = "2027-01-01T08:17:00.000Z";
const after = (hours: number) => new Date(Date.parse(last) + hours * 3_600_000);

describe("two-day schedule", () => {
  it("is due before the first run and after 47 hours", () => {
    expect(isDue(null, after(0))).toBe(true);
    expect(isDue(last, after(24))).toBe(false);
    expect(isDue(last, after(46.99))).toBe(false);
    expect(isDue(last, after(47))).toBe(true);
    // A missed day is caught by the next daily trigger.
    expect(isDue(last, after(72))).toBe(true);
  });

  it("is stale only past 50 hours, and never before the first run", () => {
    expect(isStale(null, after(1000))).toBe(false);
    expect(isStale(last, after(50))).toBe(false);
    expect(isStale(last, after(50.01))).toBe(true);
  });

  it("names the next due time", () => {
    expect(nextDueAt(null)).toBeNull();
    expect(nextDueAt(last)).toBe(after(47).toISOString());
  });
});
