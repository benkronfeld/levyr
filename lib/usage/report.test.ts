import { describe, expect, it } from "vitest";

import {
  buildUsageReport,
  formatShare,
  formatUsd,
  localDate,
  monthStart,
} from "./report";
import type { UsageSummaryRow } from "./types";

function row(overrides: Partial<UsageSummaryRow>): UsageSummaryRow {
  return {
    bucket: "2026-12-01",
    provider: "deepseek",
    feature: "add_lead",
    calls: 1,
    okCalls: 1,
    notFoundCalls: 0,
    errorCalls: 0,
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    credits: 0,
    basicSearches: 0,
    advancedSearches: 0,
    costUsd: 0,
    ...overrides,
  };
}

function sum(values: { costUsd: number }[]): number {
  return values.reduce((total, value) => total + value.costUsd, 0);
}

describe("dates", () => {
  it("reads today in the given timezone across a month boundary", () => {
    const now = new Date("2027-01-01T03:00:00Z");
    expect(localDate(now, "America/New_York")).toBe("2026-12-31");
    expect(localDate(now, "Asia/Tokyo")).toBe("2027-01-01");
    expect(monthStart(localDate(now, "America/New_York"))).toBe("2026-12-01");
  });

});

describe("buildUsageReport", () => {
  const monthRows = [
    row({ inputTokens: 1000, outputTokens: 200, costUsd: 0.1 }),
    row({
      provider: "tavily",
      feature: "lead_bio",
      calls: 3,
      credits: 4,
      basicSearches: 2,
      advancedSearches: 1,
      costUsd: 0.2,
    }),
    row({
      provider: "generect",
      feature: "linkedin_import",
      calls: 5,
      okCalls: 3,
      notFoundCalls: 2,
      costUsd: 0.3,
    }),
    row({ feature: "unattributed", costUsd: 0.0004 }),
    row({ bucket: "2026-11-01", costUsd: 99 }),
  ];

  const report = buildUsageReport({
    today: "2026-12-25",
    monthRows,
  });

  it("totals only the current month", () => {
    expect(report.monthLabel).toBe("December 2026");
    expect(report.totalUsd).toBe(0.3004);
    expect(report.budgetShare).toBeCloseTo(0.3004 / 49);
  });

  it("makes provider sums equal the total", () => {
    expect(sum(report.providers)).toBeCloseTo(report.totalUsd, 8);
  });

  it("breaks providers down", () => {
    expect(report.providers.map((p) => p.provider)).toEqual([
      "wondev",
      "deepseek",
      "tavily",
    ]);
    expect(report.providers[2]).toMatchObject({
      calls: 3,
      credits: 4,
      basicSearches: 2,
      advancedSearches: 1,
    });
  });

  it("shows Hunter only with rows", () => {
    const withHunter = buildUsageReport({
      today: "2026-12-25",
      monthRows: [row({ provider: "hunter" })],
    });
    expect(withHunter.providers.map((p) => p.provider)).toContain("hunter");
  });

  it("shows MCP calls at no cost, only with rows", () => {
    const withMcp = buildUsageReport({
      today: "2026-12-25",
      monthRows: [row({ provider: "claude_mcp", feature: "mcp", calls: 4 })],
    });
    expect(withMcp.providers.at(-1)).toMatchObject({
      label: "Claude (MCP)",
      calls: 4,
      costUsd: 0,
    });
    expect(withMcp.providers.map((p) => p.provider)).not.toContain(
      "chatgpt_mcp",
    );
    expect(withMcp.hasUsage).toBe(true);
  });

  it("reports no usage when there are no rows", () => {
    const empty = buildUsageReport({
      today: "2026-12-25",
      monthRows: [],
    });
    expect(empty.hasUsage).toBe(false);
    expect(empty.totalUsd).toBe(0);
  });
});

describe("formatting", () => {
  it("keeps sub-cent amounts visible", () => {
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(0.0004)).toBe("$0.0004");
    expect(formatUsd(0.00001)).toBe("<$0.0001");
    expect(formatUsd(12.5)).toBe("$12.50");
  });

  it("formats the budget share", () => {
    expect(formatShare(0)).toBe("0%");
    expect(formatShare(0.004)).toBe("<1%");
    expect(formatShare(0.5)).toBe("50%");
    expect(formatShare(1.001)).toBe("101%");
  });
});
