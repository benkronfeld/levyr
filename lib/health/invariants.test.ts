import { describe, expect, it } from "vitest";

import {
  findInvariants,
  type EnrollmentFacts,
  type InvariantData,
  type MailboxFacts,
  type MessageFacts,
  type SequenceFacts,
} from "./invariants";

// A Wednesday, 12:00 in New York.
const NOW = new Date("2026-12-23T17:00:00Z");

const ago = (minutes: number) =>
  new Date(NOW.getTime() - minutes * 60_000).toISOString();

const SEQUENCE: SequenceFacts = {
  id: "s1",
  status: "active",
  paused: false,
  mailboxId: "mb",
  timeZone: "America/New_York",
  windowDays: [1, 2, 3, 4, 5],
  windowStart: "09:00:00",
  windowEnd: "17:00:00",
  steps: [
    { id: "step0", position: 0 },
    { id: "step1", position: 1 },
  ],
};

const ENROLLMENT: EnrollmentFacts = {
  id: "e1",
  sequenceId: "s1",
  createdAt: ago(10_000),
  leadEmail: "Lead@Example.com",
};

const MAILBOX: MailboxFacts = {
  id: "mb",
  status: "active",
  dailyCap: 50,
  sentToday: 3,
  lastSentAt: ago(120),
};

function message(patch: Partial<MessageFacts> = {}): MessageFacts {
  return {
    id: "m1",
    enrollmentId: "e1",
    sequenceId: "s1",
    mailboxId: "mb",
    status: "scheduled",
    scheduledAt: ago(-60),
    nextAttemptAt: null,
    claimedAt: null,
    sentAt: null,
    afterSendPending: false,
    toEmail: "lead@example.com",
    ...patch,
  };
}

function data(patch: Partial<InvariantData> = {}): InvariantData {
  return {
    now: NOW,
    timeZone: "America/New_York",
    maxGapSeconds: 300,
    enrollments: [ENROLLMENT],
    sequences: [SEQUENCE],
    messages: [message()],
    sentSteps: [],
    recentSent: [],
    events: [],
    bouncedEmails: new Set(),
    mailboxes: [MAILBOX],
    ...patch,
  };
}

const codes = (patch: Partial<InvariantData>) =>
  findInvariants(data(patch)).map((found) => found.code);

describe("findInvariants", () => {
  it("finds nothing in a healthy queue", () => {
    expect(codes({})).toEqual([]);
  });

  it("flags an active enrollment with a reply or a bounce", () => {
    expect(codes({ events: [{ enrollmentId: "e1", type: "reply" }] })).toEqual([
      "active_after_reply",
    ]);
    expect(codes({ events: [{ enrollmentId: "e1", type: "bounce" }] })).toEqual(
      ["active_after_bounce"],
    );
    expect(
      codes({ events: [{ enrollmentId: "other", type: "reply" }] }),
    ).toEqual([]);
  });

  it("flags a send to a bounced address", () => {
    const bouncedEmails = new Set(["lead@example.com"]);
    expect(codes({ bouncedEmails })).toEqual(["scheduled_to_bounced"]);
    // A corrected address is not the bounced one.
    expect(
      codes({
        bouncedEmails,
        enrollments: [{ ...ENROLLMENT, leadEmail: "new@example.com" }],
      }),
    ).toEqual([]);
  });

  it("flags a duplicate send", () => {
    const sent = {
      id: "a",
      enrollmentId: "e1",
      sequenceId: "s1",
      stepId: "step0",
      gmailMessageId: "g1",
    };
    const other = { ...sent, id: "b", enrollmentId: "e2" };
    expect(codes({ recentSent: [sent, other] })).toEqual(["duplicate_send"]);
    expect(
      codes({ recentSent: [sent, { ...sent, id: "b", gmailMessageId: "g2" }] }),
    ).toEqual(["duplicate_send"]);
    expect(
      codes({ recentSent: [sent, { ...other, gmailMessageId: "g2" }] }),
    ).toEqual([]);
  });

  describe("overdue", () => {
    const late = message({ scheduledAt: ago(90) });

    it("flags a due message nothing is holding", () => {
      expect(codes({ messages: [late] })).toEqual(["overdue"]);
    });

    it.each<[string, Partial<InvariantData>]>([
      ["paused sequence", { sequences: [{ ...SEQUENCE, paused: true }] }],
      ["not a send day", { sequences: [{ ...SEQUENCE, windowDays: [1] }] }],
      [
        "window just opened",
        { sequences: [{ ...SEQUENCE, windowStart: "11:45" }] },
      ],
      [
        "window closed",
        { sequences: [{ ...SEQUENCE, windowEnd: "11:00" }] },
      ],
      [
        "window in another timezone",
        { sequences: [{ ...SEQUENCE, timeZone: "America/Los_Angeles", windowStart: "08:45" }] },
      ],
      ["daily cap", { mailboxes: [{ ...MAILBOX, sentToday: 50 }] }],
      ["paused mailbox", { mailboxes: [{ ...MAILBOX, status: "paused" }] }],
      ["backlog behind the gap", { mailboxes: [{ ...MAILBOX, lastSentAt: ago(4) }] }],
      ["review hold", { messages: [message({ scheduledAt: ago(31) })] }],
      [
        "waiting to retry",
        { messages: [{ ...late, nextAttemptAt: ago(5) }] },
      ],
      [
        "another message is sending",
        {
          messages: [
            late,
            message({ id: "m2", status: "sending", claimedAt: ago(1) }),
          ],
        },
      ],
    ])("allows for %s", (_name, patch) => {
      expect(codes({ messages: [late], ...patch })).toEqual([]);
    });
  });

  describe("no next message", () => {
    it("flags an active enrollment with nothing queued", () => {
      expect(
        codes({
          messages: [],
          sentSteps: [{ enrollmentId: "e1", stepId: "step0" }],
        }),
      ).toEqual(["no_next_message"]);
    });

    it.each<[string, Partial<InvariantData>]>([
      ["a sending row", { messages: [message({ status: "sending", claimedAt: ago(1) })] }],
      [
        "after-send pending",
        {
          messages: [
            message({ status: "sent", afterSendPending: true, sentAt: ago(1) }),
          ],
        },
      ],
      [
        "a finished step list",
        {
          messages: [],
          sentSteps: [
            { enrollmentId: "e1", stepId: "step0" },
            { enrollmentId: "e1", stepId: "step1" },
          ],
        },
      ],
      [
        "a new enrollment",
        { messages: [], enrollments: [{ ...ENROLLMENT, createdAt: ago(1) }] },
      ],
      [
        "a draft sequence",
        { messages: [], sequences: [{ ...SEQUENCE, status: "draft" }] },
      ],
    ])("allows for %s", (_name, patch) => {
      expect(codes(patch)).toEqual([]);
    });
  });

  it("flags a stuck sending row only past the window", () => {
    const sending = (minutes: number) => [
      message({ status: "sending", claimedAt: ago(minutes) }),
    ];
    expect(codes({ messages: sending(25) })).toEqual(["stuck_sending"]);
    expect(codes({ messages: sending(15) })).toEqual([]);
  });

  it("flags a stalled after-send only past the window", () => {
    const pending = (minutes: number) => [
      message({ status: "sent", afterSendPending: true, sentAt: ago(minutes) }),
    ];
    expect(codes({ messages: pending(25) })).toEqual(["stuck_after_send"]);
    expect(codes({ messages: pending(5) })).toEqual([]);
  });

  it("links a finding to its sequence", () => {
    const [found] = findInvariants(
      data({ events: [{ enrollmentId: "e1", type: "reply" }] }),
    );
    expect(found).toMatchObject({
      recordId: "e1",
      href: "/sequences/s1/engagement",
    });
  });
});
