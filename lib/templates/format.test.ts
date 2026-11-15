import { describe, expect, it } from "vitest";

import { formatTemplateDate } from "./format";

describe("formatTemplateDate", () => {
  it("formats an ISO timestamp in UTC", () => {
    expect(formatTemplateDate("2026-11-15T23:30:00.000Z")).toBe("Nov 15, 2026");
  });

  it("returns an em dash for a missing or invalid date", () => {
    expect(formatTemplateDate(null)).toBe("—");
    expect(formatTemplateDate("")).toBe("—");
    expect(formatTemplateDate("not a date")).toBe("—");
  });
});
