import { describe, expect, it } from "vitest";

import { listContactEngagement } from "@/lib/engagement/aggregate";
import type {
  EngagementEventInput,
  SequenceContactInput,
} from "@/lib/engagement/types";

const T1 = "2026-11-01T10:00:00.000Z";
const T2 = "2026-11-02T10:00:00.000Z";
const T3 = "2026-11-03T10:00:00.000Z";
const T4 = "2026-11-04T10:00:00.000Z";
const T5 = "2026-11-05T10:00:00.000Z";

function makeContact(
  overrides: Partial<SequenceContactInput> = {},
): SequenceContactInput {
  return {
    enrollmentId: "enrollment-1",
    name: "Ada Lovelace",
    email: "ada@example.com",
    ...overrides,
  };
}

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

describe("listContactEngagement", () => {
  it("returns an empty list when there are no contacts", () => {
    expect(listContactEngagement([], [])).toEqual([]);
  });

  it("returns every contact with no events as not engaged", () => {
    const rows = listContactEngagement(
      [
        makeContact({ enrollmentId: "e-1" }),
        makeContact({
          enrollmentId: "e-2",
          name: "Grace Hopper",
          email: "grace@example.com",
        }),
      ],
      [],
    );

    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          enrollmentId: "e-1",
          status: "none",
          opens: 0,
          proxyOpens: 0,
          lastActivityAt: null,
        }),
        expect.objectContaining({
          enrollmentId: "e-2",
          status: "none",
          opens: 0,
          proxyOpens: 0,
          lastActivityAt: null,
        }),
      ]),
    );
  });

  it("marks a contact with only opens as opened", () => {
    const rows = listContactEngagement([makeContact()], [makeEvent()]);

    expect(rows[0]).toMatchObject({
      status: "opened",
      opens: 1,
      proxyOpens: 0,
      lastActivityAt: T1,
    });
  });

  it("counts every open for one contact", () => {
    const rows = listContactEngagement(
      [makeContact()],
      [
        makeEvent({ occurredAt: T1 }),
        makeEvent({ occurredAt: T2 }),
        makeEvent({ occurredAt: T3 }),
      ],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ opens: 3, lastActivityAt: T3 });
  });

  it("counts proxy opens separately from all opens", () => {
    const rows = listContactEngagement(
      [makeContact()],
      [
        makeEvent({ occurredAt: T1, probableProxy: true }),
        makeEvent({ occurredAt: T2, probableProxy: false }),
        makeEvent({ occurredAt: T3, probableProxy: true }),
      ],
    );

    expect(rows[0]).toMatchObject({ opens: 3, proxyOpens: 2 });
  });

  it("marks a reply-only contact as replied with zero opens", () => {
    const rows = listContactEngagement(
      [makeContact()],
      [makeEvent({ type: "reply" })],
    );

    expect(rows[0]).toMatchObject({
      status: "replied",
      opens: 0,
      proxyOpens: 0,
      lastActivityAt: T1,
    });
  });

  it("lets a reply win over opens for status", () => {
    const rows = listContactEngagement(
      [makeContact()],
      [
        makeEvent({ type: "open", occurredAt: T1 }),
        makeEvent({ type: "open", occurredAt: T2 }),
        makeEvent({ type: "reply", occurredAt: T3 }),
      ],
    );

    expect(rows[0]).toMatchObject({
      status: "replied",
      opens: 2,
      lastActivityAt: T3,
    });
  });

  it("counts several replies as replied once", () => {
    const rows = listContactEngagement(
      [makeContact()],
      [
        makeEvent({ type: "reply", occurredAt: T1 }),
        makeEvent({ type: "reply", occurredAt: T2 }),
      ],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "replied", opens: 0 });
  });

  it("takes the newest event for last activity across opens and replies", () => {
    const rows = listContactEngagement(
      [makeContact()],
      [
        makeEvent({ type: "reply", occurredAt: T4 }),
        makeEvent({ type: "open", occurredAt: T2 }),
      ],
    );

    expect(rows[0]?.lastActivityAt).toBe(T4);
  });

  it("lists every contact exactly once even with many events", () => {
    const contacts = [
      makeContact({ enrollmentId: "e-1" }),
      makeContact({
        enrollmentId: "e-2",
        name: "Grace Hopper",
        email: "grace@example.com",
      }),
    ];
    const events = [
      makeEvent({ enrollmentId: "e-1", occurredAt: T1 }),
      makeEvent({ enrollmentId: "e-1", occurredAt: T2 }),
      makeEvent({ enrollmentId: "e-2", type: "reply", occurredAt: T3 }),
      makeEvent({ enrollmentId: "e-1", occurredAt: T4 }),
    ];

    const rows = listContactEngagement(contacts, events);

    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.enrollmentId === "e-1")).toHaveLength(1);
    expect(rows.filter((row) => row.enrollmentId === "e-2")).toHaveLength(1);
    expect(rows.find((row) => row.enrollmentId === "e-1")).toMatchObject({
      status: "opened",
      opens: 3,
    });
    expect(rows.find((row) => row.enrollmentId === "e-2")).toMatchObject({
      status: "replied",
    });
  });

  it("ignores an event for an enrollment outside the contacts", () => {
    const rows = listContactEngagement(
      [makeContact({ enrollmentId: "e-1" })],
      [
        makeEvent({ enrollmentId: "e-unknown", type: "reply" }),
        makeEvent({ enrollmentId: "e-1", occurredAt: T2 }),
      ],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      enrollmentId: "e-1",
      status: "opened",
      opens: 1,
      lastActivityAt: T2,
    });
  });

  it("leaves contacts untouched when all events belong elsewhere", () => {
    const rows = listContactEngagement(
      [makeContact({ enrollmentId: "e-1" })],
      [makeEvent({ enrollmentId: "e-other", type: "reply" })],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: "none",
      opens: 0,
      lastActivityAt: null,
    });
  });

  it("drops a contact whose email is empty", () => {
    const rows = listContactEngagement(
      [makeContact({ email: "" })],
      [makeEvent()],
    );

    expect(rows).toEqual([]);
  });

  it("drops a contact whose email is only whitespace", () => {
    const rows = listContactEngagement([makeContact({ email: "   " })], []);

    expect(rows).toEqual([]);
  });

  it("keeps a null name and the email", () => {
    const rows = listContactEngagement(
      [makeContact({ name: null, email: "nameless@example.com" })],
      [],
    );

    expect(rows[0]).toMatchObject({
      name: null,
      email: "nameless@example.com",
    });
  });

  it("carries the contact identity onto the row", () => {
    const rows = listContactEngagement(
      [
        makeContact({
          enrollmentId: "enrollment-42",
          name: "Katherine Johnson",
          email: "katherine@example.com",
        }),
      ],
      [],
    );

    expect(rows[0]).toEqual({
      enrollmentId: "enrollment-42",
      name: "Katherine Johnson",
      email: "katherine@example.com",
      status: "none",
      opens: 0,
      proxyOpens: 0,
      lastActivityAt: null,
    });
  });

  it("sorts replied before opened before not engaged", () => {
    const contacts = [
      makeContact({ enrollmentId: "e-none", name: "No Events", email: "none@example.com" }),
      makeContact({ enrollmentId: "e-opened", name: "Opened", email: "opened@example.com" }),
      makeContact({ enrollmentId: "e-replied", name: "Replied", email: "replied@example.com" }),
    ];
    const events = [
      makeEvent({ enrollmentId: "e-replied", type: "reply", occurredAt: T1 }),
      makeEvent({ enrollmentId: "e-opened", occurredAt: T5 }),
    ];

    const rows = listContactEngagement(contacts, events);

    expect(rows.map((row) => row.enrollmentId)).toEqual([
      "e-replied",
      "e-opened",
      "e-none",
    ]);
  });

  it("sorts newest activity first within a status", () => {
    const rows = listContactEngagement(
      [
        makeContact({ enrollmentId: "e-old", email: "old@example.com", name: "Old" }),
        makeContact({ enrollmentId: "e-new", email: "new@example.com", name: "New" }),
        makeContact({ enrollmentId: "e-mid", email: "mid@example.com", name: "Mid" }),
      ],
      [
        makeEvent({ enrollmentId: "e-old", occurredAt: T1 }),
        makeEvent({ enrollmentId: "e-new", occurredAt: T5 }),
        makeEvent({ enrollmentId: "e-mid", occurredAt: T3 }),
      ],
    );

    expect(rows.map((row) => row.enrollmentId)).toEqual([
      "e-new",
      "e-mid",
      "e-old",
    ]);
  });

  it("breaks equal activity by display name ascending", () => {
    const rows = listContactEngagement(
      [
        makeContact({ enrollmentId: "e-bob", name: "Bob", email: "bob@example.com" }),
        makeContact({ enrollmentId: "e-alice", name: "Alice", email: "alice@example.com" }),
      ],
      [
        makeEvent({ enrollmentId: "e-bob", occurredAt: T2 }),
        makeEvent({ enrollmentId: "e-alice", occurredAt: T2 }),
      ],
    );

    expect(rows.map((row) => row.name)).toEqual(["Alice", "Bob"]);
  });

  it("breaks equal names by enrollment id ascending", () => {
    const rows = listContactEngagement(
      [
        makeContact({ enrollmentId: "e-2", name: "Same" }),
        makeContact({ enrollmentId: "e-1", name: "Same" }),
      ],
      [
        makeEvent({ enrollmentId: "e-2", occurredAt: T2 }),
        makeEvent({ enrollmentId: "e-1", occurredAt: T2 }),
      ],
    );

    expect(rows.map((row) => row.enrollmentId)).toEqual(["e-1", "e-2"]);
  });

  it("uses the email for the name tie-break when name is null", () => {
    const rows = listContactEngagement(
      [
        makeContact({ enrollmentId: "e-2", name: null, email: "b@example.com" }),
        makeContact({ enrollmentId: "e-1", name: null, email: "a@example.com" }),
      ],
      [],
    );

    expect(rows.map((row) => row.email)).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
  });

  it("sorts a contact with no activity after dated contacts of the same status", () => {
    const rows = listContactEngagement(
      [
        makeContact({ enrollmentId: "e-undated", name: "Undated", email: "undated@example.com" }),
        makeContact({ enrollmentId: "e-dated", name: "Dated", email: "dated@example.com" }),
      ],
      [
        makeEvent({ enrollmentId: "e-undated", occurredAt: "not a date" }),
        makeEvent({ enrollmentId: "e-dated", occurredAt: T2 }),
      ],
    );

    expect(rows.map((row) => row.enrollmentId)).toEqual([
      "e-dated",
      "e-undated",
    ]);
    expect(rows.find((row) => row.enrollmentId === "e-undated")).toMatchObject({
      status: "opened",
      opens: 1,
      lastActivityAt: null,
    });
  });

  it("ignores unparseable timestamps when finding the newest activity", () => {
    const rows = listContactEngagement(
      [makeContact()],
      [
        makeEvent({ occurredAt: "not a date" }),
        makeEvent({ type: "reply", occurredAt: T2 }),
      ],
    );

    expect(rows[0]).toMatchObject({
      status: "replied",
      lastActivityAt: T2,
    });
  });

  it("keeps counts but a null activity when every timestamp is unparseable", () => {
    const rows = listContactEngagement(
      [makeContact()],
      [makeEvent({ occurredAt: "nope" })],
    );

    expect(rows[0]).toMatchObject({
      status: "opened",
      opens: 1,
      lastActivityAt: null,
    });
  });

  it("does not throw on malformed input", () => {
    const contacts = [
      null,
      { enrollmentId: 1, name: null, email: "bad@example.com" },
      makeContact({ enrollmentId: "e-1", email: "ok@example.com" }),
    ] as unknown as SequenceContactInput[];
    const events = [
      null,
      { enrollmentId: 7 },
      {
        enrollmentId: "e-1",
        type: "open",
        occurredAt: 42,
        probableProxy: "yes",
      },
    ] as unknown as EngagementEventInput[];

    expect(() => listContactEngagement(contacts, events)).not.toThrow();

    const rows = listContactEngagement(contacts, events);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      enrollmentId: "e-1",
      status: "opened",
      opens: 1,
      proxyOpens: 0,
      lastActivityAt: null,
    });
  });
});
