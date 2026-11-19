import { describe, expect, it } from "vitest";

import {
  isValidTimezone,
  mailboxCapSchema,
  normalizeSuppressionDomain,
  settingsUpdateSchema,
  suppressionCreateSchema,
  suppressionQuerySchema,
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

describe("normalizeSuppressionDomain", () => {
  it("strips scheme, path, leading @, port, and trailing dots", () => {
    expect(normalizeSuppressionDomain("https://Example.com/path?q=1")).toBe(
      "example.com",
    );
    expect(normalizeSuppressionDomain("@example.com")).toBe("example.com");
    expect(normalizeSuppressionDomain("https://@Example.com/")).toBe(
      "example.com",
    );
    expect(normalizeSuppressionDomain("example.com:8080")).toBe("example.com");
    expect(normalizeSuppressionDomain("Example.COM.")).toBe("example.com");
    expect(normalizeSuppressionDomain("//example.com/a/b")).toBe("example.com");
  });
});

describe("suppressionCreateSchema", () => {
  it("normalizes an email and defaults the reason to manual", () => {
    const result = suppressionCreateSchema.safeParse({
      email: " Ben@Example.COM ",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        email: "ben@example.com",
        reason: "manual",
      });
    }
  });

  it("normalizes a domain and keeps an explicit reason", () => {
    const result = suppressionCreateSchema.safeParse({
      domain: "https://Example.com/path",
      reason: "bounce",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        domain: "example.com",
        reason: "bounce",
      });
    }
  });

  it("requires exactly one of email or domain", () => {
    expect(
      suppressionCreateSchema.safeParse({ email: "a@example.com" }).success,
    ).toBe(true);
    expect(
      suppressionCreateSchema.safeParse({ domain: "example.com" }).success,
    ).toBe(true);
    expect(suppressionCreateSchema.safeParse({}).success).toBe(false);
    expect(
      suppressionCreateSchema.safeParse({
        email: "a@example.com",
        domain: "example.com",
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid email", () => {
    expect(suppressionCreateSchema.safeParse({ email: "not-an-email" }).success).toBe(
      false,
    );
  });

  it("rejects a multiline or malformed domain", () => {
    expect(
      suppressionCreateSchema.safeParse({ domain: "example.com\n.evil" }).success,
    ).toBe(false);
    expect(
      suppressionCreateSchema.safeParse({ domain: "not a domain" }).success,
    ).toBe(false);
    expect(suppressionCreateSchema.safeParse({ domain: "" }).success).toBe(
      false,
    );
  });
});

describe("suppressionQuerySchema", () => {
  it("defaults pagination and accepts a search term", () => {
    const result = suppressionQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ page: 1, page_size: 50 });
    }

    const searched = suppressionQuerySchema.safeParse({ q: "example.com" });
    expect(searched.success).toBe(true);
    if (searched.success) expect(searched.data.q).toBe("example.com");
  });

  it("caps the search term at 100 characters and page size at 100", () => {
    expect(suppressionQuerySchema.safeParse({ q: "x".repeat(101) }).success).toBe(
      false,
    );
    expect(
      suppressionQuerySchema.safeParse({ page_size: 101 }).success,
    ).toBe(false);
  });
});
