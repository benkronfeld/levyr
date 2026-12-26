import { describe, expect, it } from "vitest";

import { dashboardPeriod } from "@/lib/dashboard/period";
import { computeDashboardStats, type SentMessage } from "@/lib/dashboard/stats";
import type { DashboardView } from "@/lib/dashboard/types";

const timeZone = "America/New_York";
// Wednesday 23 December 2026, 10:00 in New York.
const now = new Date("2026-12-23T15:00:00Z");

function message(
  id: string,
  enrollmentId: string,
  sentAt: string,
): SentMessage {
  return { id, enrollmentId, sentAt };
}

function compute(
  view: DashboardView,
  messages: SentMessage[],
  opened: string[] = [],
  replied: string[] = [],
) {
  return computeDashboardStats({
    view,
    timeZone,
    period: dashboardPeriod(view, now, timeZone),
    messages,
    openMessageIds: new Set(opened),
    replyEnrollmentIds: new Set(replied),
  });
}

describe("computeDashboardStats", () => {
  it("returns zeros and null rates when nothing was sent", () => {
    const stats = compute("week", []);

    expect(stats.period).toEqual({
      sent: 0,
      opened: 0,
      replied: 0,
      openRate: null,
      replyRate: null,
    });
    expect(stats.sentToday).toBe(0);
    expect(stats.trend).toHaveLength(7);
    expect(stats.trend.every((b) => b.sent === 0 && b.replied === 0)).toBe(true);
  });

  it("rates opens over messages and replies over enrollments", () => {
    const stats = compute(
      "week",
      [
        // Newest first: the reply goes to the latest send in any row order.
        message("m2", "e1", "2026-12-23T14:00:00Z"),
        message("m1", "e1", "2026-12-18T15:00:00Z"),
        message("m3", "e2", "2026-12-22T15:00:00Z"),
        // Eight days ago: outside the window.
        message("m4", "e3", "2026-12-16T15:00:00Z"),
      ],
      ["m1", "m4"],
      ["e1", "e3"],
    );

    expect(stats.period).toEqual({
      sent: 3,
      opened: 1,
      replied: 1,
      openRate: 1 / 3,
      replyRate: 1 / 2,
    });
    expect(stats.sentToday).toBe(1);
    expect(stats.trend.map((b) => b.sent)).toEqual([0, 1, 0, 0, 0, 1, 1]);
    expect(stats.trend.map((b) => b.opened)).toEqual([0, 1, 0, 0, 0, 0, 0]);
    expect(stats.trend.map((b) => b.replied)).toEqual([0, 0, 0, 0, 0, 0, 1]);
  });

  it("buckets by the local day and counts a repeated row once", () => {
    const stats = compute("month", [
      // 23:30 on the 22nd in New York.
      message("m1", "e1", "2026-12-23T04:30:00Z"),
      message("m2", "e2", "2026-12-23T05:00:00Z"),
      message("m2", "e2", "2026-12-23T05:00:00Z"),
    ]);

    expect(stats.period.sent).toBe(2);
    expect(stats.sentToday).toBe(1);
    expect(stats.trend.slice(-2).map((b) => b.sent)).toEqual([1, 1]);
  });

  it("totals the 12 months shown and drops anything older", () => {
    const stats = compute("year", [
      message("old", "e1", "2025-12-31T15:00:00Z"),
      message("first", "e2", "2026-01-01T15:00:00Z"),
      message("now", "e3", "2026-12-23T14:00:00Z"),
    ]);

    expect(stats.trend[0]).toEqual({
      start: "2026-01-01",
      sent: 1,
      opened: 0,
      replied: 0,
    });
    expect(stats.period.sent).toBe(2);
    expect(stats.trend.reduce((sum, b) => sum + b.sent, 0)).toBe(2);
  });
});
