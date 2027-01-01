import { describe, expect, it } from "vitest";

import {
  buildDemoBar,
  buildWondevBar,
  nextMonthStart,
  parseUsageBar,
} from "./month";
import { localDate, monthStart } from "./report";

describe("month boundaries", () => {
  const zone = "America/New_York";

  it("stays in December until midnight in the Settings timezone", () => {
    const today = localDate(new Date("2027-01-01T04:59:59Z"), zone);
    expect(monthStart(today)).toBe("2026-12-01");
    expect(nextMonthStart(today)).toBe("2027-01-01");
  });

  it("rolls over to January at local midnight", () => {
    const today = localDate(new Date("2027-01-01T05:00:00Z"), zone);
    expect(monthStart(today)).toBe("2027-01-01");
    expect(nextMonthStart(today)).toBe("2027-02-01");
  });

  it("handles short months", () => {
    expect(nextMonthStart("2027-02-28")).toBe("2027-03-01");
    expect(nextMonthStart("2028-01-31")).toBe("2028-02-01");
  });
});

describe("buildWondevBar", () => {
  const today = "2026-12-30";

  it("fills against spend plus the balance without a budget", () => {
    expect(
      buildWondevBar({ today, spentUsd: 2, leftUsd: 48, budgetUsd: null }),
    ).toMatchObject({
      used: 2,
      limit: 50,
      share: 0.04,
      source: "balance",
      resetsOn: "2027-01-01",
    });
  });

  it("puts the budget before the balance", () => {
    expect(
      buildWondevBar({ today, spentUsd: 5, leftUsd: 48, budgetUsd: 20 }),
    ).toMatchObject({ limit: 20, share: 0.25, source: "budget" });
  });

  it("has nothing to fill against without either", () => {
    expect(
      buildWondevBar({ today, spentUsd: 5, leftUsd: null, budgetUsd: null }),
    ).toMatchObject({ used: 5, limit: null, share: null, source: "none" });
  });

  it("reads as full when nothing is spent and nothing is left", () => {
    expect(
      buildWondevBar({ today, spentUsd: 0, leftUsd: 0, budgetUsd: null }),
    ).toMatchObject({ limit: 0, share: 1 });
  });
});

describe("parseUsageBar", () => {
  const bar = buildDemoBar({ today: "2026-12-30", used: 3, cap: 30 });

  it("reads a bar back", () => {
    expect(parseUsageBar(JSON.parse(JSON.stringify(bar)))).toEqual(bar);
    expect(bar).toMatchObject({ share: 0.1, source: "demo" });
  });

  it("refuses anything else", () => {
    expect(parseUsageBar(null)).toBeNull();
    expect(parseUsageBar({ error: "internal_error" })).toBeNull();
    expect(parseUsageBar({ ...bar, source: "other" })).toBeNull();
    expect(parseUsageBar({ ...bar, used: "3" })).toBeNull();
  });
});
