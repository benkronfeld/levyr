import { describe, expect, it } from "vitest";

import { formatPerformance, formatRate } from "./format";
import type { SequenceMetrics } from "./types";

describe("formatRate", () => {
  it("renders null and non-finite rates as an em dash", () => {
    expect(formatRate(null)).toBe("—");
    expect(formatRate(Number.NaN)).toBe("—");
  });

  it("renders rounded percentages", () => {
    expect(formatRate(0)).toBe("0%");
    expect(formatRate(0.435)).toBe("44%");
    expect(formatRate(0.5)).toBe("50%");
    expect(formatRate(1)).toBe("100%");
  });
});

describe("formatPerformance", () => {
  it("renders all four performance strings", () => {
    const metrics: SequenceMetrics = {
      scheduled: 12,
      sent: 8,
      opened: 3,
      open_rate: 0.375,
      sent_enrollments: 6,
      replied_enrollments: 1,
      reply_rate: 1 / 6,
    };

    expect(formatPerformance(metrics)).toEqual({
      scheduled: "12",
      sent: "8",
      open: "38%",
      reply: "17%",
    });
  });

  it("uses the em dash for empty denominators", () => {
    const metrics: SequenceMetrics = {
      scheduled: 0,
      sent: 0,
      opened: 0,
      open_rate: null,
      sent_enrollments: 0,
      replied_enrollments: 0,
      reply_rate: null,
    };

    expect(formatPerformance(metrics)).toEqual({
      scheduled: "0",
      sent: "0",
      open: "—",
      reply: "—",
    });
  });
});
