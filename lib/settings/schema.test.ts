import { describe, expect, it } from "vitest";

import {
  isValidTimezone,
  mailboxCapSchema,
  mailboxUpdateSchema,
  settingsUpdateSchema,
  timezoneSchema,
} from "./schema";

describe("timezone validation", () => {
  it("accepts IANA zone names", () => {
    expect(isValidTimezone("America/New_York")).toBe(true);
    expect(isValidTimezone("Europe/London")).toBe(true);
    expect(timezoneSchema.safeParse("America/New_York").success).toBe(true);
  });

  it("rejects unknown zones and blank values", () => {
    expect(isValidTimezone("Not/AZone")).toBe(false);
    expect(timezoneSchema.safeParse("Not/AZone").success).toBe(false);
    expect(timezoneSchema.safeParse("").success).toBe(false);
  });
});

describe("settingsUpdateSchema", () => {
  it("accepts a single valid field", () => {
    expect(settingsUpdateSchema.safeParse({ default_daily_cap: 0 }).success).toBe(
      true,
    );
    expect(
      settingsUpdateSchema.safeParse({ default_daily_cap: 1000 }).success,
    ).toBe(true);
    expect(
      settingsUpdateSchema.safeParse({ timezone: "Europe/London" }).success,
    ).toBe(true);
    expect(
      settingsUpdateSchema.safeParse({ min_gap_seconds: 15 }).success,
    ).toBe(true);
  });

  it("rejects an empty patch", () => {
    expect(settingsUpdateSchema.safeParse({}).success).toBe(false);
  });

  it("enforces the daily cap range", () => {
    expect(
      settingsUpdateSchema.safeParse({ default_daily_cap: -1 }).success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ default_daily_cap: 1001 }).success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ default_daily_cap: 12.5 }).success,
    ).toBe(false);
  });

  it("enforces the gap range", () => {
    expect(
      settingsUpdateSchema.safeParse({ min_gap_seconds: 14 }).success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ max_gap_seconds: 3601 }).success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({
        min_gap_seconds: 60,
        max_gap_seconds: 3600,
      }).success,
    ).toBe(true);
  });

  it("rejects a max gap below the min gap", () => {
    const result = settingsUpdateSchema.safeParse({
      min_gap_seconds: 300,
      max_gap_seconds: 120,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["max_gap_seconds"]);
    }
  });

  it("accepts the default send window fields", () => {
    expect(
      settingsUpdateSchema.safeParse({
        default_window_days: [1, 3, 5],
        default_window_start: "09:00",
        default_window_end: "17:00",
      }).success,
    ).toBe(true);
    expect(
      settingsUpdateSchema.safeParse({ default_window_days: [1] }).success,
    ).toBe(true);
  });

  it("rejects an empty, repeated, or out-of-range day set", () => {
    expect(
      settingsUpdateSchema.safeParse({ default_window_days: [] }).success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ default_window_days: [1, 1, 2] }).success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ default_window_days: [0, 1] }).success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ default_window_days: [1, 8] }).success,
    ).toBe(false);
  });

  it("no longer accepts a default template setting", () => {
    const id = "0b5c2a4e-4c8f-4a5b-9f0e-2d1c3b4a5e6f";
    // Unknown keys are stripped, so this is an empty patch and is rejected.
    expect(
      settingsUpdateSchema.safeParse({ default_template_id: id }).success,
    ).toBe(false);
  });

  it("rejects a malformed time and an end before the start", () => {
    expect(
      settingsUpdateSchema.safeParse({ default_window_start: "25:00" }).success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ default_window_end: "9:00" }).success,
    ).toBe(false);

    const result = settingsUpdateSchema.safeParse({
      default_window_start: "17:00",
      default_window_end: "09:00",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["default_window_end"]);
    }
  });
});

describe("settingsUpdateSchema won.dev budget", () => {
  const accepts = (value: unknown) =>
    settingsUpdateSchema.safeParse({ wondev_monthly_budget_usd: value }).success;

  it("accepts a budget on its own, and null to clear it", () => {
    for (const value of [0.01, 19.99, 50, 100_000, null]) {
      expect(accepts(value)).toBe(true);
    }
  });

  it("rejects amounts that are not a usable budget", () => {
    for (const value of [0, -5, 1.005, 100_000.01, NaN, Infinity, "50"]) {
      expect(accepts(value)).toBe(false);
    }
  });
});

describe("mailboxCapSchema", () => {
  it("accepts the inclusive 0-1000 range", () => {
    expect(mailboxCapSchema.safeParse({ daily_cap: 0 }).success).toBe(true);
    expect(mailboxCapSchema.safeParse({ daily_cap: 1000 }).success).toBe(true);
  });

  it("rejects out-of-range and missing values", () => {
    expect(mailboxCapSchema.safeParse({ daily_cap: -1 }).success).toBe(false);
    expect(mailboxCapSchema.safeParse({ daily_cap: 1001 }).success).toBe(false);
    expect(mailboxCapSchema.safeParse({}).success).toBe(false);
  });
});

describe("mailboxUpdateSchema", () => {
  it("accepts a daily cap, a signature, or both", () => {
    expect(mailboxUpdateSchema.safeParse({ daily_cap: 25 }).success).toBe(true);
    expect(
      mailboxUpdateSchema.safeParse({ signature: "<p>Ben</p>" }).success,
    ).toBe(true);
    expect(
      mailboxUpdateSchema.safeParse({
        daily_cap: 25,
        signature: "<p>Ben</p>",
      }).success,
    ).toBe(true);
  });

  it("rejects an empty patch and an invalid cap", () => {
    expect(mailboxUpdateSchema.safeParse({}).success).toBe(false);
    expect(mailboxUpdateSchema.safeParse({ daily_cap: 1001 }).success).toBe(
      false,
    );
  });

  it("stores an empty editor as a null signature", () => {
    const result = mailboxUpdateSchema.safeParse({ signature: "<p></p>" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.signature).toBeNull();
  });

  it("caps the signature length", () => {
    expect(
      mailboxUpdateSchema.safeParse({ signature: "x".repeat(20_001) }).success,
    ).toBe(false);
  });
});

