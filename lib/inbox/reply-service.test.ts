import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/spike/access", () => ({
  getMailboxAccess: vi.fn(),
}));
vi.mock("@/lib/gmail/client", () => ({
  getThread: vi.fn(),
  getThreadMetadata: vi.fn(),
  sendMessage: vi.fn(),
  findMessageByRfc822Id: vi.fn(),
}));
vi.mock("@/lib/gmail/mime", () => ({
  buildMessage: vi.fn(),
}));
vi.mock("@/lib/supabase/inbox", () => ({
  getThreadContext: vi.fn(),
  findManualReplyByToken: vi.fn(),
  reserveManualReply: vi.fn(),
  updateManualReply: vi.fn(),
}));
vi.mock("@/lib/supabase/mailboxes", () => ({
  getMailboxAddressSet: vi.fn(),
  setMailboxStatus: vi.fn(),
}));
vi.mock("@/lib/supabase/suppression", () => ({
  isSuppressed: vi.fn(),
}));

import { findMessageByRfc822Id, getThreadMetadata, sendMessage } from "@/lib/gmail/client";
import { GmailApiError } from "@/lib/gmail/errors";
import { buildMessage } from "@/lib/gmail/mime";
import { sendReply } from "@/lib/inbox/reply-service";
import { getMailboxAccess } from "@/lib/spike/access";
import {
  findManualReplyByToken,
  getThreadContext,
  reserveManualReply,
  updateManualReply,
} from "@/lib/supabase/inbox";
import {
  getMailboxAddressSet,
  setMailboxStatus,
} from "@/lib/supabase/mailboxes";
import { isSuppressed } from "@/lib/supabase/suppression";

const TOKEN = "11111111-1111-4111-8111-111111111111";
const BODY = "<p>Hello <strong>there</strong></p>";
const SENT_MESSAGE_ID = "<sent@test>";

const context = {
  threadId: "t1",
  mailboxId: "mb1",
  enrollmentId: "e1",
  sequenceId: "s1",
  sequenceName: "Sequence",
  fallbackTo: "lead@example.com",
  fallbackSubject: "Hello",
};

const access = {
  mailbox: { address: "me@example.com", status: "active" },
  accessToken: "access-token",
};

function threadMetadata(extra: unknown[] = []) {
  return {
    id: "t1",
    historyId: null,
    messages: [
      {
        id: "m1",
        threadId: "t1",
        labelIds: [],
        snippet: "",
        headers: {
          from: "Lead <lead@example.com>",
          to: "me@example.com",
          subject: "Hello",
          "message-id": "<m1@example.com>",
        },
      },
      ...extra,
    ],
  };
}

const sentMessage = {
  id: "sent1",
  threadId: "t1",
  labelIds: [],
  snippet: "",
  headers: { "message-id": SENT_MESSAGE_ID },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(buildMessage).mockReturnValue({
    mime: "mime",
    raw: "raw",
    rfc822MessageId: SENT_MESSAGE_ID,
  });
  vi.mocked(getThreadContext).mockResolvedValue(context);
  vi.mocked(findManualReplyByToken).mockResolvedValue(null);
  vi.mocked(getMailboxAccess).mockResolvedValue(access as never);
  vi.mocked(getThreadMetadata).mockResolvedValue(threadMetadata() as never);
  vi.mocked(getMailboxAddressSet).mockResolvedValue(
    new Set(["me@example.com"]),
  );
  vi.mocked(isSuppressed).mockResolvedValue(false);
  vi.mocked(sendMessage).mockResolvedValue({ id: "g1", threadId: "t1" });
  vi.mocked(reserveManualReply).mockResolvedValue("row1");
  vi.mocked(updateManualReply).mockResolvedValue(undefined);
  vi.mocked(setMailboxStatus).mockResolvedValue(undefined);
  vi.mocked(findMessageByRfc822Id).mockResolvedValue(null);
});

describe("sendReply suppression", () => {
  it("refuses a suppressed recipient before building or sending", async () => {
    vi.mocked(isSuppressed).mockResolvedValue(true);

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "recipient_suppressed",
    });
    expect(buildMessage).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("checks the resolved Reply-To address, not the From address", async () => {
    vi.mocked(getThreadMetadata).mockResolvedValue(
      threadMetadata([
        {
          id: "m2",
          threadId: "t1",
          labelIds: [],
          snippet: "",
          headers: {
            from: "Lead <lead@example.com>",
            "reply-to": "Assistant <assistant@example.com>",
            "message-id": "<m2@example.com>",
          },
        },
      ]) as never,
    );
    vi.mocked(isSuppressed).mockImplementation(
      async (email) => email === "assistant@example.com",
    );

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "recipient_suppressed",
    });
  });
});

describe("sendReply idempotency", () => {
  it("returns the recorded result for a sent token without sending again", async () => {
    vi.mocked(findManualReplyByToken).mockResolvedValue({
      id: "row1",
      gmailMessageId: "g1",
      threadId: "t1",
      status: "sent",
      sentAt: "2026-11-19T12:00:00.000Z",
      error: null,
    });

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toEqual({
      id: "g1",
      threadId: "t1",
      date: "2026-11-19T12:00:00.000Z",
    });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(reserveManualReply).not.toHaveBeenCalled();
  });

  it("refuses a blind resend for a failed token", async () => {
    vi.mocked(findManualReplyByToken).mockResolvedValue({
      id: "row1",
      gmailMessageId: null,
      threadId: "t1",
      status: "failed",
      sentAt: "2026-11-19T12:00:00.000Z",
      error: "rate_limited",
    });

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "reply_already_attempted",
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("returns the winner's result when a concurrent submission loses the reservation", async () => {
    vi.mocked(findManualReplyByToken)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "row1",
        gmailMessageId: "g1",
        threadId: "t1",
        status: "sent",
        sentAt: "2026-11-19T12:00:00.000Z",
        error: null,
      });
    vi.mocked(reserveManualReply).mockRejectedValue(new Error("duplicate key"));

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toEqual({
      id: "g1",
      threadId: "t1",
      date: "2026-11-19T12:00:00.000Z",
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("refuses a concurrent submission whose row is still in flight", async () => {
    vi.mocked(findManualReplyByToken)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "row1",
        gmailMessageId: null,
        threadId: "t1",
        status: "pending",
        sentAt: "2026-11-19T12:00:00.000Z",
        error: null,
      });
    vi.mocked(reserveManualReply).mockRejectedValue(new Error("duplicate key"));

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "reply_already_attempted",
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe("sendReply failure handling", () => {
  it("pauses the mailbox and returns mailbox_not_active on an auth failure", async () => {
    vi.mocked(getMailboxAccess).mockRejectedValue(
      new GmailApiError("revoked", { status: 401, authError: true }),
    );

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "mailbox_not_active",
    });
    expect(setMailboxStatus).toHaveBeenCalledWith("mb1", "paused");
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("records a failed row for a definite 429 failure", async () => {
    vi.mocked(sendMessage).mockRejectedValue(
      new GmailApiError("rate limited", { status: 429 }),
    );

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "reply_send_failed",
    });
    expect(updateManualReply).toHaveBeenCalledWith(
      "row1",
      expect.objectContaining({ status: "failed", gmailMessageId: null }),
    );
  });

  it("reconciles an ambiguous failure from the thread before reporting it", async () => {
    vi.mocked(sendMessage).mockRejectedValue(
      new GmailApiError("timeout", { status: 0 }),
    );
    vi.mocked(getThreadMetadata)
      .mockResolvedValueOnce(threadMetadata() as never)
      .mockResolvedValueOnce(threadMetadata([sentMessage]) as never);

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "sent1",
      threadId: "t1",
    });
    expect(findMessageByRfc822Id).not.toHaveBeenCalled();
    expect(updateManualReply).toHaveBeenCalledWith(
      "row1",
      expect.objectContaining({ status: "sent", gmailMessageId: "sent1" }),
    );
  });

  it("falls back to the RFC 822 search when the thread does not show it", async () => {
    vi.mocked(sendMessage).mockRejectedValue(
      new GmailApiError("timeout", { status: 0 }),
    );
    vi.mocked(getThreadMetadata)
      .mockResolvedValueOnce(threadMetadata() as never)
      .mockResolvedValueOnce(threadMetadata() as never);
    vi.mocked(findMessageByRfc822Id).mockResolvedValue({
      id: "sent2",
      threadId: "t1",
    });

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "sent2",
    });
    expect(updateManualReply).toHaveBeenCalledWith(
      "row1",
      expect.objectContaining({ status: "sent", gmailMessageId: "sent2" }),
    );
  });

  it("records a failed row when an ambiguous send is nowhere in Gmail", async () => {
    vi.mocked(sendMessage).mockRejectedValue(
      new GmailApiError("timeout", { status: 0 }),
    );
    vi.mocked(getThreadMetadata)
      .mockResolvedValueOnce(threadMetadata() as never)
      .mockResolvedValueOnce(threadMetadata() as never);
    vi.mocked(findMessageByRfc822Id).mockResolvedValue(null);

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "reply_send_failed",
    });
    expect(updateManualReply).toHaveBeenCalledWith(
      "row1",
      expect.objectContaining({ status: "failed" }),
    );
  });

  it("records a successful send on the reserved row", async () => {
    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "g1",
    });
    expect(reserveManualReply).toHaveBeenCalledWith(
      expect.objectContaining({ clientToken: TOKEN, threadId: "t1" }),
    );
    expect(updateManualReply).toHaveBeenCalledWith(
      "row1",
      expect.objectContaining({ status: "sent", gmailMessageId: "g1" }),
    );
  });

  it("still succeeds when the post-send manual_replies row cannot be written", async () => {
    vi.mocked(updateManualReply).mockRejectedValue(new Error("db down"));

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "g1",
      threadId: "t1",
    });
  });
});
