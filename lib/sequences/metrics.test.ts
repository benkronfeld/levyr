import { describe, expect, it } from "vitest";

import { computeSequenceMetrics } from "./metrics";
import type { SequenceMetrics } from "./types";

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
