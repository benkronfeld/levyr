import { describe, expect, it } from "vitest";

import { listStatus } from "@/components/sequences/sequence-status-badge";

import { computeSequenceMetrics, summarizeSequences } from "./metrics";
import type { SequenceListRow, SequenceMetrics } from "./types";

function empty(): SequenceMetrics {
  return {
    scheduled: 0,
    sent: 0,
    opened: 0,
    open_rate: null,
    sent_enrollments: 0,
    replied_enrollments: 0,
    reply_rate: null,
  };
}

describe("computeSequenceMetrics", () => {
  it("returns zero shapes for requested sequences with no messages", () => {
    const metrics = computeSequenceMetrics({
      sequenceIds: ["s1", "s2"],
      sentMessages: [],
      openMessageIds: new Set(),
      replyEnrollmentIds: new Set(),
      scheduledCountBySequence: new Map(),
    });

    expect(metrics.get("s1")).toEqual(empty());
    expect(metrics.get("s2")).toEqual(empty());
    expect(metrics.size).toBe(2);
  });

  it("counts distinct sent message ids only", () => {
    const metrics = computeSequenceMetrics({
      sequenceIds: ["s1"],
      sentMessages: [
        { id: "m1", enrollment_id: "e1", sequence_id: "s1" },
        { id: "m1", enrollment_id: "e1", sequence_id: "s1" },
        { id: "m2", enrollment_id: "e1", sequence_id: "s1" },
      ],
      openMessageIds: new Set(),
      replyEnrollmentIds: new Set(),
      scheduledCountBySequence: { s1: 0 },
    });

    expect(metrics.get("s1")?.sent).toBe(2);
    expect(metrics.get("s1")?.sent_enrollments).toBe(1);
  });

  it("counts only sent messages as opened", () => {
    const metrics = computeSequenceMetrics({
      sequenceIds: ["s1"],
      sentMessages: [
        { id: "m1", enrollment_id: "e1", sequence_id: "s1" },
        { id: "m2", enrollment_id: "e2", sequence_id: "s1" },
      ],
      openMessageIds: new Set(["m1", "m-stray"]),
      replyEnrollmentIds: new Set(),
      scheduledCountBySequence: new Map(),
    });

    expect(metrics.get("s1")?.opened).toBe(1);
    expect(metrics.get("s1")?.open_rate).toBe(0.5);
  });

  it("reports null rates when the denominators are zero", () => {
    const metrics = computeSequenceMetrics({
      sequenceIds: ["s1"],
      sentMessages: [],
      openMessageIds: new Set(["m1"]),
      replyEnrollmentIds: new Set(["e1"]),
      scheduledCountBySequence: new Map([["s1", 3]]),
    });

    expect(metrics.get("s1")).toMatchObject({
      scheduled: 3,
      open_rate: null,
      reply_rate: null,
    });
  });

  it("counts replied enrollments as the intersection with sent enrollments", () => {
    const metrics = computeSequenceMetrics({
      sequenceIds: ["s1"],
      sentMessages: [
        { id: "m1", enrollment_id: "e1", sequence_id: "s1" },
        { id: "m2", enrollment_id: "e2", sequence_id: "s1" },
      ],
      openMessageIds: new Set(),
      // e3 never received a sent message, so it must not count.
      replyEnrollmentIds: new Set(["e1", "e3"]),
      scheduledCountBySequence: new Map(),
    });

    expect(metrics.get("s1")?.sent_enrollments).toBe(2);
    expect(metrics.get("s1")?.replied_enrollments).toBe(1);
    expect(metrics.get("s1")?.reply_rate).toBe(0.5);
  });

  it("maps scheduled counts and defaults missing sequences to 0", () => {
    const metrics = computeSequenceMetrics({
      sequenceIds: ["s1", "s2"],
      sentMessages: [],
      openMessageIds: new Set(),
      replyEnrollmentIds: new Set(),
      scheduledCountBySequence: new Map([["s1", 7]]),
    });

    expect(metrics.get("s1")?.scheduled).toBe(7);
    expect(metrics.get("s2")?.scheduled).toBe(0);
  });

  it("ignores messages attributed to sequences outside the request", () => {
    const metrics = computeSequenceMetrics({
      sequenceIds: ["s1"],
      sentMessages: [
        { id: "m1", enrollment_id: "e1", sequence_id: "s1" },
        { id: "m2", enrollment_id: "e2", sequence_id: "other" },
      ],
      openMessageIds: new Set(["m1", "m2"]),
      replyEnrollmentIds: new Set(["e1", "e2"]),
      scheduledCountBySequence: new Map(),
    });

    expect(metrics.get("s1")).toMatchObject({ sent: 1, opened: 1 });
    expect(metrics.has("other")).toBe(false);
  });
});

function row(
  status: SequenceListRow["status"],
  metrics: Partial<SequenceMetrics> = {},
  { complete = false, pausedAt = null as string | null } = {},
): SequenceListRow {
  // Only the fields the summary and the Status column read.
  return {
    status,
    paused_at: pausedAt,
    metrics: { ...empty(), ...metrics },
    progression: { steps: [], sent_messages: 0, total_messages: 0, complete },
  } as unknown as SequenceListRow;
}

describe("summarizeSequences", () => {
  it("returns zero counts and null rates with no sequences", () => {
    expect(summarizeSequences([])).toEqual({
      active: 0,
      scheduled: 0,
      sent: 0,
      open_rate: null,
      reply_rate: null,
    });
  });

  it("computes rates from summed counts, not from averaged rates", () => {
    const summary = summarizeSequences([
      row("active", {
        scheduled: 2,
        sent: 1,
        opened: 1,
        open_rate: 1,
        sent_enrollments: 1,
        replied_enrollments: 1,
        reply_rate: 1,
      }),
      row("completed", {
        scheduled: 3,
        sent: 9,
        opened: 0,
        open_rate: 0,
        sent_enrollments: 4,
        replied_enrollments: 0,
        reply_rate: 0,
      }),
      row("draft"),
    ]);

    expect(summary).toMatchObject({
      scheduled: 5,
      sent: 10,
      open_rate: 0.1,
      reply_rate: 0.2,
    });
  });

  it("counts as active exactly the rows the table shows as Active", () => {
    const rows = [
      row("draft"),
      row("active"),
      row("active", {}, { pausedAt: "2026-01-01T00:00:00Z" }),
      row("active", {}, { complete: true }),
      row("completed"),
    ];

    expect(summarizeSequences(rows).active).toBe(2);
    expect(rows.filter((r) => listStatus(r) === "active")).toHaveLength(2);
  });
});
