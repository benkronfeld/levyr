import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/engine/reconcile", () => ({ reconcileStuckMessage: vi.fn() }));
vi.mock("@/lib/spike/check-mailbox", () => ({ checkMailbox: vi.fn() }));
vi.mock("@/lib/supabase/mailboxes", () => ({ getMailbox: vi.fn(), listMailboxes: vi.fn() }));
vi.mock("@/lib/supabase/messages", () => ({ createNextMessage: vi.fn(), getMessageById: vi.fn() }));
vi.mock("@/lib/supabase/sequences", () => ({ markSequenceCompletedIfDone: vi.fn() }));
vi.mock("@/lib/recovery/gmail", () => ({ inspectGmail: vi.fn() }));
vi.mock("@/lib/recovery/data", () => ({
  activateEnrollment: vi.fn(),
  getAddressHistory: vi.fn(),
  getManualReplyIds: vi.fn(),
  getRecoveryContext: vi.fn(),
  recordFoundSend: vi.fn(),
  reopenSequence: vi.fn(),
  requeueRow: vi.fn(),
  unqueueRow: vi.fn(),
}));

import { reconcileStuckMessage } from "@/lib/engine/reconcile";
import {
  activateEnrollment,
  getAddressHistory,
  getManualReplyIds,
  getRecoveryContext,
  recordFoundSend,
  reopenSequence,
  requeueRow,
  unqueueRow,
  type RecoveryContext,
} from "@/lib/recovery/data";
import { inspectGmail } from "@/lib/recovery/gmail";
import { checkMailbox } from "@/lib/spike/check-mailbox";
import { getMailbox, listMailboxes } from "@/lib/supabase/mailboxes";
import { createNextMessage, getMessageById } from "@/lib/supabase/messages";
import { markSequenceCompletedIfDone } from "@/lib/supabase/sequences";

import {
  reactivateEnrollment,
  reconcileMessage,
  requeueMessage,
  rerunPoll,
} from "./actions";

const FAILED = {
  id: "m1",
  enrollment_id: "e1",
  step_id: "s0",
  mailbox_id: "box",
  status: "failed",
  claimed_at: "2026-12-01T10:00:00Z",
  to_email: "jane@acme.com",
  rendered_subject: "Hello",
  rfc822_message_id: "<a@b>",
  error: "send_unconfirmed",
};

function context(patch: Partial<RecoveryContext> = {}): RecoveryContext {
  return {
    enrollment: {
      id: "e1",
      sequence_id: "q1",
      lead_id: "l1",
      status: "stopped",
      created_at: "2026-11-30T00:00:00Z",
    },
    lead: { email: "jane@acme.com" },
    sequence: {
      status: "completed",
      paused_at: null,
      mailbox_id: "box",
      timezone: "UTC",
      window_days: [1, 2, 3, 4, 5, 6, 7],
      window_start: "00:00",
      window_end: "23:59",
    },
    steps: [
      { id: "s0", position: 0, days_after_previous: 0 },
      { id: "s1", position: 1, days_after_previous: 3 },
    ],
    messages: [{ ...FAILED, thread_id: null, gmail_message_id: null, sent_at: null } as never],
    ...patch,
  };
}

/** Step 0 sent, step 1 in the given state (or missing). */
function followUp(status?: string): RecoveryContext {
  const sent = {
    id: "m0",
    step_id: "s0",
    mailbox_id: "box",
    status: "sent",
    thread_id: "t0",
    gmail_message_id: "g0",
    to_email: "jane@acme.com",
    sent_at: "2026-12-01T10:00:00Z",
    error: null,
  };
  const next = { ...sent, id: "m1", step_id: "s1", status, sent_at: null, gmail_message_id: null, thread_id: null };
  return context({ messages: (status ? [sent, next] : [sent]) as never });
}

const CLEAN = { replied: false, bounced: false, activeElsewhere: false, knownGmailIds: new Set<string>() };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getMessageById).mockResolvedValue(FAILED as never);
  vi.mocked(getRecoveryContext).mockResolvedValue(context());
  vi.mocked(getAddressHistory).mockResolvedValue(CLEAN);
  vi.mocked(getManualReplyIds).mockResolvedValue([]);
  vi.mocked(inspectGmail).mockResolvedValue({ unrecorded: [], heard: null });
  vi.mocked(getMailbox).mockResolvedValue({ status: "active" } as never);
  vi.mocked(requeueRow).mockResolvedValue(true);
  vi.mocked(recordFoundSend).mockResolvedValue(true);
  vi.mocked(reopenSequence).mockResolvedValue(true);
  vi.mocked(activateEnrollment).mockResolvedValue("activated");
  vi.mocked(createNextMessage).mockResolvedValue({ id: "new" } as never);
});

function expectNothingQueued() {
  expect(requeueRow).not.toHaveBeenCalled();
  expect(createNextMessage).not.toHaveBeenCalled();
  expect(activateEnrollment).not.toHaveBeenCalled();
}

const BLOCKS: [string, () => void, RegExp][] = [
  ["a recorded reply", () => vi.mocked(getAddressHistory).mockResolvedValue({ ...CLEAN, replied: true }), /replied/],
  ["a recorded bounce", () => vi.mocked(getAddressHistory).mockResolvedValue({ ...CLEAN, bounced: true }), /bounced/],
  ["a reply only Gmail has", () => vi.mocked(inspectGmail).mockResolvedValue({ unrecorded: [], heard: "reply" }), /replied/],
  ["a bounce only Gmail has", () => vi.mocked(inspectGmail).mockResolvedValue({ unrecorded: [], heard: "bounce" }), /bounced/],
  ["an active enrollment elsewhere", () => vi.mocked(getAddressHistory).mockResolvedValue({ ...CLEAN, activeElsewhere: true }), /another sequence/],
  ["a failed Gmail check", () => vi.mocked(inspectGmail).mockRejectedValue(new Error("503")), /could not be checked/],
  ["a paused mailbox", () => vi.mocked(getMailbox).mockResolvedValue({ status: "paused" } as never), /Reconnect/],
];

describe("requeueMessage", () => {
  it("queues the same row and reactivates", async () => {
    await expect(requeueMessage("m1")).resolves.toMatchObject({ outcome: "done" });
    expect(requeueRow).toHaveBeenCalledWith("m1", "failed", expect.objectContaining({ toEmail: "jane@acme.com" }));
    expect(activateEnrollment).toHaveBeenCalledWith("e1");
    expect(createNextMessage).not.toHaveBeenCalled();
  });

  it.each(BLOCKS)("refuses on %s", async (_, arrange, message) => {
    arrange();
    const result = await requeueMessage("m1");
    expect(result.outcome).toBe("refused");
    expect(result.message).toMatch(message);
    expectNothingQueued();
  });

  it.each([
    ["a missing row", null],
    ["a sending row", { ...FAILED, status: "sending" }],
    ["a sent row", { ...FAILED, status: "sent" }],
    ["a just-attempted row", { ...FAILED, claimed_at: new Date().toISOString() }],
    ["a row with no mailbox", { ...FAILED, mailbox_id: null }],
  ])("refuses %s", async (_, row) => {
    vi.mocked(getMessageById).mockResolvedValue(row as never);
    await expect(requeueMessage("m1")).resolves.toMatchObject({ outcome: "refused" });
    expectNothingQueued();
  });

  it.each([
    ["a deleted lead", { lead: null }],
    ["a draft sequence", { sequence: { ...context().sequence!, status: "draft" } }],
    ["a paused sequence", { sequence: { ...context().sequence!, status: "active", paused_at: "2026-12-01T00:00:00Z" } }],
    ["a replied enrollment", { enrollment: { ...context().enrollment, status: "replied" as const } }],
  ])("refuses %s", async (_, patch) => {
    vi.mocked(getRecoveryContext).mockResolvedValue(context(patch));
    await expect(requeueMessage("m1")).resolves.toMatchObject({ outcome: "refused" });
    expectNothingQueued();
  });

  const found = { mailboxId: "box", id: "g9", threadId: "t9", subject: "Hello", sentAt: "2026-12-01T10:00:05Z", rfc822MessageId: "<real@gmail>" };

  it("records a send found in Gmail and queues nothing", async () => {
    vi.mocked(inspectGmail).mockResolvedValue({ unrecorded: [found], heard: null });
    await expect(requeueMessage("m1")).resolves.toMatchObject({ outcome: "done" });
    expect(recordFoundSend).toHaveBeenCalledWith("m1", expect.objectContaining({ gmailMessageId: "g9" }));
    expectNothingQueued();
  });

  it.each([
    ["another subject", [{ ...found, subject: "Lunch" }]],
    ["two candidates", [found, { ...found, id: "g10" }]],
  ])("refuses on unrecorded email with %s", async (_, unrecorded) => {
    vi.mocked(inspectGmail).mockResolvedValue({ unrecorded, heard: null });
    await expect(requeueMessage("m1")).resolves.toMatchObject({ outcome: "refused" });
    expect(recordFoundSend).not.toHaveBeenCalled();
    expectNothingQueued();
  });

  // send.ts still sends when the subject snapshot could not be stored.
  it.each([null, ""])("refuses on any unrecorded email when the stored subject is %j", async (subject) => {
    vi.mocked(getMessageById).mockResolvedValue({ ...FAILED, rendered_subject: subject, rfc822_message_id: null } as never);
    vi.mocked(inspectGmail).mockResolvedValue({ unrecorded: [{ ...found, subject: "" }], heard: null });
    await expect(requeueMessage("m1")).resolves.toMatchObject({ outcome: "refused" });
    expect(recordFoundSend).not.toHaveBeenCalled();
    expectNothingQueued();
  });

  it("undoes the queued row when the lead became active elsewhere", async () => {
    vi.mocked(activateEnrollment).mockResolvedValue("conflict");
    await expect(requeueMessage("m1")).resolves.toMatchObject({ outcome: "refused" });
    expect(unqueueRow).toHaveBeenCalledWith("m1", "failed", "send_unconfirmed");
    expect(markSequenceCompletedIfDone).toHaveBeenCalledWith("q1");
  });

  it("does nothing more when the row changed under it", async () => {
    vi.mocked(requeueRow).mockResolvedValue(false);
    await expect(requeueMessage("m1")).resolves.toMatchObject({ outcome: "refused" });
    expect(activateEnrollment).not.toHaveBeenCalled();
  });
});

describe("reactivateEnrollment", () => {
  it("requeues the cancelled follow-up row", async () => {
    vi.mocked(getRecoveryContext).mockResolvedValue(followUp("cancelled"));
    await expect(reactivateEnrollment("e1")).resolves.toMatchObject({ outcome: "done" });
    expect(requeueRow).toHaveBeenCalledWith("m1", "cancelled", expect.anything());
    expect(createNextMessage).not.toHaveBeenCalled();
  });

  it("creates the follow-up row only for the unsent step", async () => {
    vi.mocked(getRecoveryContext).mockResolvedValue(followUp());
    await expect(reactivateEnrollment("e1")).resolves.toMatchObject({ outcome: "done" });
    expect(createNextMessage).toHaveBeenCalledWith(expect.objectContaining({ stepId: "s1" }));
  });

  it.each(BLOCKS)("refuses on %s", async (_, arrange, message) => {
    vi.mocked(getRecoveryContext).mockResolvedValue(followUp("cancelled"));
    arrange();
    const result = await reactivateEnrollment("e1");
    expect(result.outcome).toBe("refused");
    expect(result.message).toMatch(message);
    expectNothingQueued();
  });

  it.each(["sending", "failed"])("refuses while the next email is %s", async (status) => {
    vi.mocked(getRecoveryContext).mockResolvedValue(followUp(status));
    await expect(reactivateEnrollment("e1")).resolves.toMatchObject({ outcome: "refused" });
    expectNothingQueued();
  });

  it("refuses an enrollment that is not stopped", async () => {
    vi.mocked(getRecoveryContext).mockResolvedValue(
      context({ enrollment: { ...context().enrollment, status: "bounced" } }),
    );
    await expect(reactivateEnrollment("e1")).resolves.toMatchObject({ outcome: "refused" });
    expectNothingQueued();
  });

  it("refuses when every step has been sent", async () => {
    const all = followUp("sent");
    vi.mocked(getRecoveryContext).mockResolvedValue(all);
    await expect(reactivateEnrollment("e1")).resolves.toMatchObject({ outcome: "refused" });
    expectNothingQueued();
  });

  it("refuses when Gmail holds an unrecorded send", async () => {
    vi.mocked(getRecoveryContext).mockResolvedValue(followUp("cancelled"));
    vi.mocked(inspectGmail).mockResolvedValue({ unrecorded: [{ id: "x" } as never], heard: null });
    await expect(reactivateEnrollment("e1")).resolves.toMatchObject({ outcome: "refused" });
    expectNothingQueued();
  });

  it("cancels the row again on a unique violation", async () => {
    vi.mocked(getRecoveryContext).mockResolvedValue(followUp());
    vi.mocked(activateEnrollment).mockResolvedValue("conflict");
    await expect(reactivateEnrollment("e1")).resolves.toMatchObject({ outcome: "refused" });
    expect(unqueueRow).toHaveBeenCalledWith("new", "cancelled", "recovery_refused");
  });
});

describe("reconcileMessage and rerunPoll", () => {
  it.each([
    [null, "refused"],
    ["pending", "refused"],
    ["reconciled", "done"],
    ["failed", "done"],
  ] as const)("maps %s to %s", async (outcome, expected) => {
    vi.mocked(reconcileStuckMessage).mockResolvedValue(outcome);
    await expect(reconcileMessage("m1")).resolves.toMatchObject({ outcome: expected });
  });

  it("polls only active mailboxes and reports a failure", async () => {
    vi.mocked(listMailboxes).mockResolvedValue([
      { id: "a", status: "active" },
      { id: "b", status: "active" },
      { id: "c", status: "paused" },
    ] as never);
    vi.mocked(checkMailbox).mockRejectedValueOnce(new Error("x")).mockResolvedValue({} as never);
    await expect(rerunPoll()).resolves.toMatchObject({ outcome: "refused" });
    expect(checkMailbox).toHaveBeenCalledTimes(2);
  });

  it("refuses with no active mailbox", async () => {
    vi.mocked(listMailboxes).mockResolvedValue([]);
    await expect(rerunPoll()).resolves.toMatchObject({ outcome: "refused" });
  });
});
