import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/finder/wondev-account", () => ({
  getWondevLeftUsd: vi.fn(),
  getWondevSpentUsd: vi.fn(),
}));
vi.mock("@/lib/supabase/api-usage", () => ({ getUsageSummary: vi.fn() }));
vi.mock("@/lib/supabase/settings", () => ({ getSettings: vi.fn() }));
vi.mock("@/lib/supabase/wondev-budget", () => ({ getWondevBudget: vi.fn() }));

import {
  getWondevLeftUsd,
  getWondevSpentUsd,
} from "@/lib/finder/wondev-account";
import { getUsageSummary } from "@/lib/supabase/api-usage";
import { getSettings } from "@/lib/supabase/settings";
import { getWondevBudget } from "@/lib/supabase/wondev-budget";
import type { UsageSummaryRow } from "@/lib/usage/types";

import { getMonthUsageBar } from "./month-service";

const row = (
  provider: UsageSummaryRow["provider"],
  bucket: string,
  costUsd: number,
) => ({ provider, bucket, costUsd }) as UsageSummaryRow;

beforeEach(() => {
  vi.useFakeTimers();
  // Already January in UTC, still December in New York.
  vi.setSystemTime(new Date("2027-01-01T02:00:00Z"));
  vi.mocked(getSettings).mockResolvedValue({
    timezone: "America/New_York",
  } as Awaited<ReturnType<typeof getSettings>>);
  vi.mocked(getUsageSummary).mockResolvedValue([
    row("wondev", "2026-12-01", 0.1),
    row("wondev", "2026-12-01", 0.2),
    row("wondev", "2027-01-01", 5),
    row("tavily", "2026-12-01", 9),
  ]);
  vi.mocked(getWondevLeftUsd).mockResolvedValue(null);
  vi.mocked(getWondevSpentUsd).mockResolvedValue(null);
  vi.mocked(getWondevBudget).mockResolvedValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("getMonthUsageBar", () => {
  it("shows won.dev's own figure for the days of this month so far", async () => {
    vi.mocked(getWondevSpentUsd).mockResolvedValue(2.08);
    expect(await getMonthUsageBar()).toMatchObject({ used: 2.08 });
    // Still 31 December in New York.
    expect(getWondevSpentUsd).toHaveBeenCalledWith(31);
    expect(getUsageSummary).not.toHaveBeenCalled();
  });

  it("falls back to the app's log in the Settings timezone", async () => {
    expect(await getMonthUsageBar()).toMatchObject({
      used: 0.3,
      limit: null,
      source: "none",
      resetsOn: "2027-01-01",
    });
    expect(getUsageSummary).toHaveBeenCalledWith({
      bucket: "month",
      from: "2026-12-01",
      timezone: "America/New_York",
    });
  });

  it("measures against spend plus what is left without a budget", async () => {
    vi.mocked(getWondevLeftUsd).mockResolvedValue(2.7);
    const bar = await getMonthUsageBar();
    expect(bar.source).toBe("balance");
    expect(bar.limit).toBeCloseTo(3);
  });

  it("measures against the budget without asking won.dev", async () => {
    vi.mocked(getWondevBudget).mockResolvedValue(10);
    expect(await getMonthUsageBar()).toMatchObject({
      limit: 10,
      source: "budget",
    });
    expect(getWondevLeftUsd).not.toHaveBeenCalled();
  });

  it("fails when the spend cannot be read", async () => {
    vi.mocked(getUsageSummary).mockRejectedValue(new Error("down"));
    await expect(getMonthUsageBar()).rejects.toThrow("down");
  });
});
