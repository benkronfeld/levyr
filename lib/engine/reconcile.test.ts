import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/gmail/client", () => ({ findMessageByRfc822Id: vi.fn() }));
vi.mock("@/lib/spike/access", () => ({ getMailboxAccess: vi.fn() }));
vi.mock("@/lib/engine/after-send", () => ({
  markSentAndAdvance: vi.fn(),
  runAfterSend: vi.fn(),
}));
vi.mock("@/lib/supabase/enrollments", () => ({
  stopEnrollmentIfActive: vi.fn(),
}));
vi.mock("@/lib/supabase/messages", () => ({
  cancelRemainingMessages: vi.fn(),
  clearAfterSendPending: vi.fn(),
  failMessage: vi.fn(),
  getAfterSendPendingMessages: vi.fn(),
  getClaimedMessageByRfc822Id: vi.fn(),
  getStuckSendingMessages: vi.fn(),
  MAX_RECONCILE_ATTEMPTS: 3,
  markMessageSent: vi.fn(),
  recordReconcileAttempt: vi.fn(),
}));

import { markSentAndAdvance } from "@/lib/engine/after-send";
import { findMessageByRfc822Id } from "@/lib/gmail/client";
import { GmailApiError } from "@/lib/gmail/errors";
import { getMailboxAccess } from "@/lib/spike/access";
import {
  clearAfterSendPending,
  getClaimedMessageByRfc822Id,
  getStuckSendingMessages,
  markMessageSent,
  recordReconcileAttempt,
} from "@/lib/supabase/messages";

import { reconcileStuckMessages } from "./reconcile";

const ROW = {
  id: "message-1",
  enrollment_id: "enrollment-1",
  mailbox_id: "mailbox-1",
  rfc822_message_id: "<id@example.com>",
  rendered_subject: "Subject",
  rendered_body: "<p>Body</p>",
  rendered_body_text: "Body",
} as unknown as Awaited<ReturnType<typeof getStuckSendingMessages>>[number];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getStuckSendingMessages).mockResolvedValue([ROW]);
  vi.mocked(getMailboxAccess).mockResolvedValue({
    accessToken: "token",
    mailbox: { signature: null },
  } as unknown as Awaited<ReturnType<typeof getMailboxAccess>>);
  vi.mocked(recordReconcileAttempt).mockResolvedValue(1);
  vi.mocked(getClaimedMessageByRfc822Id).mockResolvedValue(null);
  vi.mocked(markSentAndAdvance).mockResolvedValue(undefined);
  vi.mocked(markMessageSent).mockResolvedValue(undefined);
  vi.mocked(clearAfterSendPending).mockResolvedValue(undefined);
});

describe("reconcileStuckMessages", () => {
  it("leaves a row pending without counting a transient access error", async () => {
    vi.mocked(getMailboxAccess).mockRejectedValue(
      new GmailApiError("rate limited", { status: 429, retryable: true }),
    );

    const result = await reconcileStuckMessages();

    expect(result).toEqual({ reconciled: 0, failed: 0, pending: 1 });
    expect(recordReconcileAttempt).toHaveBeenCalledWith("message-1", false);
  });

  it("counts a revoked token toward the unconfirmed cap", async () => {
    vi.mocked(getMailboxAccess).mockRejectedValue(
      new GmailApiError("revoked", { status: 401, authError: true }),
    );

    await reconcileStuckMessages();

    expect(recordReconcileAttempt).toHaveBeenCalledWith("message-1", true);
  });

  it("treats a 403 rate limit as a transient lookup error", async () => {
    vi.mocked(findMessageByRfc822Id).mockRejectedValue(
      new GmailApiError("quota", {
        status: 403,
        reason: "rateLimitExceeded",
      }),
    );

    const result = await reconcileStuckMessages();

    expect(result).toEqual({ reconciled: 0, failed: 0, pending: 1 });
    expect(recordReconcileAttempt).toHaveBeenCalledWith("message-1", false);
  });

  it("reconciles a found message", async () => {
    vi.mocked(findMessageByRfc822Id).mockResolvedValue({
      id: "gmail-1",
      threadId: "thread-1",
    });
    vi.mocked(getClaimedMessageByRfc822Id).mockResolvedValue({
      messageId: "message-1",
    } as unknown as Awaited<
      ReturnType<typeof getClaimedMessageByRfc822Id>
    >);

    const result = await reconcileStuckMessages();

    expect(result).toEqual({ reconciled: 1, failed: 0, pending: 0 });
    expect(markSentAndAdvance).toHaveBeenCalled();
  });

  it("records a found message with no context and clears the pending flag", async () => {
    vi.mocked(findMessageByRfc822Id).mockResolvedValue({
      id: "gmail-1",
      threadId: "thread-1",
    });

    const result = await reconcileStuckMessages();

    expect(result).toEqual({ reconciled: 1, failed: 0, pending: 0 });
    expect(markMessageSent).toHaveBeenCalled();
    expect(clearAfterSendPending).toHaveBeenCalledWith("message-1");
  });

  it("rotates without failing when a reconcile persist throws", async () => {
    vi.mocked(findMessageByRfc822Id).mockResolvedValue({
      id: "gmail-1",
      threadId: "thread-1",
    });
    vi.mocked(getClaimedMessageByRfc822Id).mockResolvedValue({
      messageId: "message-1",
    } as unknown as Awaited<
      ReturnType<typeof getClaimedMessageByRfc822Id>
    >);
    vi.mocked(markSentAndAdvance).mockRejectedValue(new Error("db down"));

    const result = await reconcileStuckMessages();

    expect(result).toEqual({ reconciled: 0, failed: 0, pending: 1 });
    expect(recordReconcileAttempt).toHaveBeenCalledWith("message-1", false);
  });

  it("leaves a row pending when the context read fails", async () => {
    vi.mocked(findMessageByRfc822Id).mockResolvedValue({
      id: "gmail-1",
      threadId: "thread-1",
    });
    vi.mocked(getClaimedMessageByRfc822Id).mockRejectedValue(
      new Error("transient read"),
    );

    const result = await reconcileStuckMessages();

    expect(result).toEqual({ reconciled: 0, failed: 0, pending: 1 });
    expect(recordReconcileAttempt).toHaveBeenCalledWith("message-1", false);
  });

  it("fails the row and stops the enrollment at the attempt cap", async () => {
    vi.mocked(getMailboxAccess).mockRejectedValue(
      new GmailApiError("revoked", { status: 401, authError: true }),
    );
    vi.mocked(recordReconcileAttempt).mockResolvedValue(3);

    const result = await reconcileStuckMessages();

    expect(result).toEqual({ reconciled: 0, failed: 1, pending: 0 });
  });
});
