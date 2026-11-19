import { describe, expect, it } from "vitest";

import { aggregateEngagement } from "@/lib/engagement/aggregate";
import type { EngagementEventInput } from "@/lib/engagement/types";

const T1 = "2026-11-01T10:00:00.000Z";
const T2 = "2026-11-02T10:00:00.000Z";
const T3 = "2026-11-03T10:00:00.000Z";
const T4 = "2026-11-04T10:00:00.000Z";
const T5 = "2026-11-05T10:00:00.000Z";

function makeEvent(
  overrides: Partial<EngagementEventInput> = {},
): EngagementEventInput {
  return {
    enrollmentId: "enrollment-1",
    type: "open",
    occurredAt: T1,
    probableProxy: false,
    sequenceId: "sequence-1",
    sequenceName: "Sequence One",
    name: "Ada Lovelace",
    email: "ada@example.com",
    ...overrides,
  };
}

describe("aggregateEngagement", () => {
  it("returns an empty list when there are no events", () => {
    expect(aggregateEngagement([])).toEqual([]);
  });

  it("counts a single open", () => {
    const rows = aggregateEngagement([makeEvent()]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      enrollmentId: "enrollment-1",
      opens: 1,
      proxyOpens: 0,
      replied: false,
      lastActivityAt: T1,
    });
  });

  it("counts multiple opens for one enrollment", () => {
    const rows = aggregateEngagement([
      makeEvent({ occurredAt: T1 }),
      makeEvent({ occurredAt: T2 }),
      makeEvent({ occurredAt: T3 }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.opens).toBe(3);
  });

  it("counts proxy opens separately from all opens", () => {
    const rows = aggregateEngagement([
      makeEvent({ occurredAt: T1, probableProxy: true }),
      makeEvent({ occurredAt: T2, probableProxy: false }),
      makeEvent({ occurredAt: T3, probableProxy: true }),
    ]);

    expect(rows[0]).toMatchObject({ opens: 3, proxyOpens: 2 });
  });

  it("does not count probableProxy on reply events", () => {
    const rows = aggregateEngagement([
      makeEvent({ type: "reply", probableProxy: true }),
    ]);

    expect(rows[0]).toMatchObject({
      opens: 0,
      proxyOpens: 0,
      replied: true,
    });
  });

  it("marks a reply-only contact as replied with zero opens", () => {
    const rows = aggregateEngagement([makeEvent({ type: "reply" })]);

    expect(rows[0]).toMatchObject({ opens: 0, proxyOpens: 0, replied: true });
  });

  it("counts several replies but stores replied once", () => {
    const rows = aggregateEngagement([
      makeEvent({ type: "reply", occurredAt: T1 }),
      makeEvent({ type: "reply", occurredAt: T2 }),
    ]);

    expect(rows[0]).toMatchObject({ replied: true, opens: 0 });
  });

  it("takes a later open over an earlier reply for last activity", () => {
    const rows = aggregateEngagement([
      makeEvent({ type: "reply", occurredAt: T1 }),
      makeEvent({ type: "open", occurredAt: T3 }),
    ]);

    expect(rows[0]?.lastActivityAt).toBe(T3);
  });

  it("takes a later reply over an earlier open for last activity", () => {
    const rows = aggregateEngagement([
      makeEvent({ type: "open", occurredAt: T1 }),
      makeEvent({ type: "reply", occurredAt: T4 }),
    ]);

    expect(rows[0]?.lastActivityAt).toBe(T4);
  });

  it("groups events by enrollment into separate rows", () => {
    const rows = aggregateEngagement([
      makeEvent({ enrollmentId: "enrollment-1", occurredAt: T1 }),
      makeEvent({
        enrollmentId: "enrollment-2",
        occurredAt: T2,
        email: "grace@example.com",
        name: "Grace Hopper",
      }),
      makeEvent({ enrollmentId: "enrollment-1", occurredAt: T3 }),
    ]);

    expect(rows).toHaveLength(2);
    const first = rows.find((row) => row.enrollmentId === "enrollment-1");
    const second = rows.find((row) => row.enrollmentId === "enrollment-2");
    expect(first).toMatchObject({ opens: 2, lastActivityAt: T3 });
    expect(second).toMatchObject({
      email: "grace@example.com",
      opens: 1,
      lastActivityAt: T2,
    });
  });

  it("keeps the sequence metadata from the group's first event", () => {
    const rows = aggregateEngagement([
      makeEvent({ sequenceId: "first-id", sequenceName: "First name" }),
      makeEvent({ sequenceId: "second-id", sequenceName: "Second name" }),
    ]);

    expect(rows[0]).toMatchObject({
      sequenceId: "first-id",
      sequenceName: "First name",
    });
  });

  it("keeps a null name but still returns the email", () => {
    const rows = aggregateEngagement([
      makeEvent({ name: null, email: "nameless@example.com" }),
    ]);

    expect(rows[0]).toMatchObject({ name: null, email: "nameless@example.com" });
  });

  it("drops a contact whose email is empty", () => {
    const rows = aggregateEngagement([makeEvent({ email: "" })]);

    expect(rows).toEqual([]);
  });

  it("drops a contact whose email is only whitespace", () => {
    const rows = aggregateEngagement([makeEvent({ email: "   " })]);

    expect(rows).toEqual([]);
  });

  it("sorts rows by newest activity first", () => {
    const rows = aggregateEngagement([
      makeEvent({ enrollmentId: "e-older", occurredAt: T1 }),
      makeEvent({ enrollmentId: "e-newer", occurredAt: T5 }),
      makeEvent({ enrollmentId: "e-middle", occurredAt: T3 }),
    ]);

    expect(rows.map((row) => row.enrollmentId)).toEqual([
      "e-newer",
      "e-middle",
      "e-older",
    ]);
  });

  it("breaks equal timestamps by display name ascending", () => {
    const rows = aggregateEngagement([
      makeEvent({ enrollmentId: "e-bob", name: "Bob", occurredAt: T2 }),
      makeEvent({ enrollmentId: "e-alice", name: "Alice", occurredAt: T2 }),
    ]);

    expect(rows.map((row) => row.name)).toEqual(["Alice", "Bob"]);
  });

  it("breaks equal display names by enrollment id ascending", () => {
    const rows = aggregateEngagement([
      makeEvent({ enrollmentId: "e-2", name: "Same", occurredAt: T2 }),
      makeEvent({ enrollmentId: "e-1", name: "Same", occurredAt: T2 }),
    ]);

    expect(rows.map((row) => row.enrollmentId)).toEqual(["e-1", "e-2"]);
  });

  it("uses the email for the name tie-break when name is null", () => {
    const rows = aggregateEngagement([
      makeEvent({
        enrollmentId: "e-2",
        name: null,
        email: "b@example.com",
        occurredAt: T2,
      }),
      makeEvent({
        enrollmentId: "e-1",
        name: null,
        email: "a@example.com",
        occurredAt: T2,
      }),
    ]);

    expect(rows.map((row) => row.email)).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
  });

  it("ignores unparseable timestamps when finding the newest activity", () => {
    const rows = aggregateEngagement([
      makeEvent({ type: "open", occurredAt: "not a date" }),
      makeEvent({ type: "reply", occurredAt: T2 }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.lastActivityAt).toBe(T2);
  });

  it("keeps a parseable timestamp when a later event is unparseable", () => {
    const rows = aggregateEngagement([
      makeEvent({ type: "open", occurredAt: T3 }),
      makeEvent({ type: "reply", occurredAt: "still not a date" }),
    ]);

    expect(rows[0]?.lastActivityAt).toBe(T3);
  });

  it("drops a group whose timestamps are all unparseable", () => {
    const rows = aggregateEngagement([
      makeEvent({ occurredAt: "nope" }),
      makeEvent({ type: "reply", occurredAt: "also nope" }),
    ]);

    expect(rows).toEqual([]);
  });

  it("drops only the unusable group and keeps the rest", () => {
    const rows = aggregateEngagement([
      makeEvent({ enrollmentId: "e-bad", occurredAt: "nope" }),
      makeEvent({ enrollmentId: "e-good", occurredAt: T2 }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.enrollmentId).toBe("e-good");
  });

  it("preserves the group's contact and sequence fields on the row", () => {
    const rows = aggregateEngagement([
      makeEvent({
        name: "Katherine Johnson",
        email: "katherine@example.com",
        sequenceId: "sequence-42",
        sequenceName: "Founders",
      }),
    ]);

    expect(rows[0]).toEqual({
      enrollmentId: "enrollment-1",
      sequenceId: "sequence-42",
      sequenceName: "Founders",
      name: "Katherine Johnson",
      email: "katherine@example.com",
      opens: 1,
      proxyOpens: 0,
      replied: false,
      lastActivityAt: T1,
    });
  });
});
