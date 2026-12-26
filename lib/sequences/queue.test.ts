import { describe, expect, it } from "vitest";

import {
  describeQueueState,
  type QueueMailboxInput,
  type QueueStateInput,
} from "./queue";

/** Wednesday 12:00:00 UTC. */
const NOW = new Date("2026-12-23T12:00:00.000Z");

const MAILBOX: QueueMailboxInput = {
  status: "active",
  nextSendNotBefore: null,
  dailyCap: 20,
  sentToday: 0,
};

function ago(ms: number, now: Date = NOW): string {
  return new Date(now.getTime() - ms).toISOString();
}

function input(patch: Partial<QueueStateInput> = {}): QueueStateInput {
  return {
    status: "scheduled",
    error: null,
    claimedAt: null,
    scheduledAt: ago(60 * 60_000),
    nextAttemptAt: null,
    enrollmentStatus: "active",
    hasLead: true,
    leadEmail: "jane@acme.com",
    sequenceStatus: "active",
    sequencePaused: false,
    mailbox: MAILBOX,
    timezone: "UTC",
    windowDays: [1, 2, 3, 4, 5],
    windowStart: "09:00:00",
    windowEnd: "17:00:00",
    ...patch,
  };
}

function state(patch: Partial<QueueStateInput> = {}, now: Date = NOW) {
  return describeQueueState(input(patch), now).state;
}

function reason(patch: Partial<QueueStateInput> = {}, now: Date = NOW) {
  return describeQueueState(input(patch), now).reason;
}

describe("failed and sending", () => {
  it("explains a failed row from the stored error, ahead of any block", () => {
    const failed = { status: "failed", enrollmentStatus: "stopped" } as const;
    expect(state({ ...failed, error: "send_rejected" })).toBe("failed");
    expect(reason({ ...failed, error: "send_rejected" })).toBe(
      "Gmail rejected the message.",
    );
    expect(reason({ ...failed, error: "something odd" })).toBe(
      "something odd.",
    );
    expect(reason(failed)).toBe("The send failed.");
  });

  it("awaits reconciliation only past ten minutes", () => {
    const sending = (claimedAt: string | null) =>
      reason({ status: "sending", claimedAt });
    expect(sending(ago(10 * 60_000))).toBe("Sending now.");
    expect(sending(ago(10 * 60_000 + 1))).toMatch(/reconciliation/);
    expect(sending(null)).toBe("Sending now.");
    expect(state({ status: "sending" })).toBe("sending");
  });
});

describe("blocked", () => {
  it.each<[Partial<QueueStateInput>, RegExp]>([
    [{ enrollmentStatus: "replied" }, /enrollment/],
    [{ hasLead: false, leadEmail: null }, /deleted/],
    [{ leadEmail: " " }, /no email/],
    [{ sequenceStatus: "draft" }, /not active/],
    [{ sequencePaused: true }, /paused/],
    [{ mailbox: null }, /No mailbox/],
    [{ mailbox: { ...MAILBOX, status: "paused" } }, /mailbox is paused/],
    [{ mailbox: { ...MAILBOX, status: "disconnected" } }, /disconnected/],
  ])("blocks %o", (patch, expected) => {
    expect(state(patch)).toBe("blocked");
    expect(reason(patch)).toMatch(expected);
  });

  it("wins over retry backoff and a future due time", () => {
    expect(
      state({
        sequencePaused: true,
        nextAttemptAt: ago(-60_000),
        scheduledAt: ago(-60_000),
      }),
    ).toBe("blocked");
  });
});

describe("retry and upcoming", () => {
  it("holds for a retry backoff and includes the error", () => {
    const patch = { nextAttemptAt: ago(-1), error: "Rate limit exceeded" };
    expect(state(patch)).toBe("held");
    expect(reason(patch)).toBe(
      "Waiting to retry. Last error: Rate limit exceeded.",
    );
  });

  it("releases a retry at exactly next_attempt_at", () => {
    expect(state({ nextAttemptAt: ago(0) })).toBe("due");
  });

  it("is upcoming only while scheduled_at is in the future", () => {
    expect(state({ scheduledAt: ago(-1) })).toBe("upcoming");
    expect(state({ scheduledAt: ago(0) })).toBe("held");
  });
});

describe("held", () => {
  it("holds when sent today equals the cap", () => {
    const full = { mailbox: { ...MAILBOX, sentToday: 20 } };
    expect(state(full)).toBe("held");
    expect(reason(full)).toMatch("(20/20)");
    expect(state({ mailbox: { ...MAILBOX, sentToday: 19 } })).toBe("due");
  });

  it("includes the window start and excludes the window end", () => {
    const at = (time: string) =>
      state({}, new Date(`2026-12-23T${time}Z`));
    const early = { scheduledAt: "2026-12-22T00:00:00.000Z" };
    expect(state(early, new Date("2026-12-23T08:59:59.999Z"))).toBe("held");
    expect(state(early, new Date("2026-12-23T09:00:00.000Z"))).toBe("due");
    expect(state(early, new Date("2026-12-23T16:59:59.999Z"))).toBe("due");
    expect(state(early, new Date("2026-12-23T17:00:00.000Z"))).toBe("held");
    expect(at("12:00:00.000")).toBe("due");
  });

  it("holds on a day the sequence does not send", () => {
    expect(reason({ windowDays: [1] })).toMatch(/send days/);
  });

  it("reads the day and window in the sequence timezone", () => {
    // 12:00 UTC Wednesday is 07:00 in New York and 01:00 Thursday in Auckland.
    expect(state({ timezone: "America/New_York" })).toBe("held");
    expect(
      state({ timezone: "America/New_York", windowStart: "07:00" }),
    ).toBe("due");
    expect(
      reason({ timezone: "Pacific/Auckland", windowDays: [3] }),
    ).toMatch(/send days/);
    expect(
      state({
        timezone: "Pacific/Auckland",
        windowDays: [4],
        windowStart: "00:00",
      }),
    ).toBe("due");
  });

  it("holds until the mailbox gap passes", () => {
    const gap = (nextSendNotBefore: string) =>
      state({ mailbox: { ...MAILBOX, nextSendNotBefore } });
    expect(gap(ago(-1))).toBe("held");
    expect(gap(ago(0))).toBe("due");
  });

  it("releases the review window at exactly two minutes", () => {
    expect(state({ scheduledAt: ago(2 * 60_000 - 1) })).toBe("held");
    expect(state({ scheduledAt: ago(2 * 60_000) })).toBe("due");
  });

  it("skips the review wait in the window's final two minutes", () => {
    const at = (iso: string) => {
      const now = new Date(iso);
      return state({ scheduledAt: ago(0, now) }, now);
    };
    expect(at("2026-12-23T16:57:59.999Z")).toBe("held");
    expect(at("2026-12-23T16:58:00.000Z")).toBe("due");
    expect(at("2026-12-23T16:59:59.000Z")).toBe("due");
    expect(at("2026-12-23T17:00:00.000Z")).toBe("held");
  });
});

