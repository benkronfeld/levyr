import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/health/record", () => ({ recordAppError: vi.fn() }));
vi.mock("@/lib/spike/access", () => ({
  getMailboxAccess: vi.fn(),
}));
vi.mock("@/lib/gmail/client", () => ({
  getThread: vi.fn(),
  getThreadMetadata: vi.fn(),
  sendMessage: vi.fn(),
  findMessageByRfc822Id: vi.fn(),
}));
vi.mock("@/lib/gmail/sent", () => ({
  findSentMessage: vi.fn(),
  readSentMessageId: vi.fn(),
}));
vi.mock("@/lib/gmail/mime", () => ({
  buildMessage: vi.fn(),
}));
vi.mock("@/lib/supabase/inbox", () => ({
  getThreadContext: vi.fn(),
  findManualReplyByToken: vi.fn(),
  reserveManualReply: vi.fn(),
  updateManualReply: vi.fn(),
  deleteManualReply: vi.fn(),
}));
vi.mock("@/lib/supabase/poll", () => ({
  stampManualReplyAttempt: vi.fn(),
}));
vi.mock("@/lib/supabase/mailboxes", () => ({
  getMailboxAddressSet: vi.fn(),
  setMailboxStatus: vi.fn(),
}));

import {
  findMessageByRfc822Id,
  getThread,
  getThreadMetadata,
  sendMessage,
} from "@/lib/gmail/client";
import { GmailApiError } from "@/lib/gmail/errors";
import { findSentMessage } from "@/lib/gmail/sent";
import { buildMessage } from "@/lib/gmail/mime";
import { openThread, sendReply } from "@/lib/inbox/reply-service";
import { getMailboxAccess } from "@/lib/spike/access";
import {
  deleteManualReply,
  findManualReplyByToken,
  getThreadContext,
  reserveManualReply,
  updateManualReply,
} from "@/lib/supabase/inbox";
import {
  getMailboxAddressSet,
  setMailboxStatus,
} from "@/lib/supabase/mailboxes";

const TOKEN = "11111111-1111-4111-8111-111111111111";
const BODY = "<p>Hello <strong>there</strong></p>";
const SENT_MESSAGE_ID = "<sent@test>";
const SENT_AT = "2026-11-19T12:00:00.000Z";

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

function existingRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "row1",
    mailboxId: "mb1",
    gmailMessageId: null,
    threadId: "t1",
    rfc822MessageId: SENT_MESSAGE_ID,
    status: "pending",
    sentAt: null,
    error: null,
    ...overrides,
  };
}

function fullMessage(overrides: Record<string, unknown> = {}) {
  const headers = {
    from: "Jordan Lee <jordan@acme.com>",
    to: "me@example.com",
    subject: "Hello",
    date: "Thu, 19 Nov 2026 10:00:00 +0000",
    "message-id": "<m1@example.com>",
  };
  return {
    id: "m1",
    threadId: "t1",
    labelIds: [],
    snippet: "",
    payload: {
      mimeType: "text/plain",
      headers: [],
      bodyData: Buffer.from("hello").toString("base64"),
      parts: [],
    },
    ...overrides,
    headers: { ...headers, ...(overrides.headers as object | undefined) },
  };
}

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
  vi.mocked(sendMessage).mockResolvedValue({ id: "g1", threadId: "t1" });
  vi.mocked(reserveManualReply).mockResolvedValue("row1");
  vi.mocked(updateManualReply).mockResolvedValue(undefined);
  vi.mocked(deleteManualReply).mockResolvedValue(undefined);
  vi.mocked(setMailboxStatus).mockResolvedValue(undefined);
  vi.mocked(findMessageByRfc822Id).mockResolvedValue(null);
  vi.mocked(findSentMessage).mockResolvedValue(null);
  vi.mocked(getThread).mockResolvedValue({
    id: "t1",
    historyId: null,
    messages: [fullMessage()],
  } as never);
});

describe("sendReply signature", () => {
  it("appends the mailbox signature to both MIME parts", async () => {
    vi.mocked(getMailboxAccess).mockResolvedValue({
      mailbox: {
        address: "me@example.com",
        status: "active",
        signature: "<p>Ben Kronfeld</p>",
      },
      accessToken: "access-token",
    } as never);

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "g1",
    });

    const built = vi.mocked(buildMessage).mock.calls[0]?.[0];
    expect(built?.body).toContain("Ben Kronfeld");
    expect(built?.html).toContain('data-smartmail="gmail_signature"');
    expect(built?.html).toContain("Ben Kronfeld");
  });
});

describe("sendReply idempotency", () => {
  it("returns the recorded result for a sent token without sending again", async () => {
    vi.mocked(findManualReplyByToken).mockResolvedValue(
      existingRow({ status: "sent", gmailMessageId: "g1", sentAt: SENT_AT }) as never,
    );

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toEqual({
      id: "g1",
      threadId: "t1",
      date: SENT_AT,
      // The client must refetch: the current draft may differ from what was sent.
      replayed: true,
    });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(reserveManualReply).not.toHaveBeenCalled();
  });

  it("releases a definite failed row and retries the same token", async () => {
    vi.mocked(findManualReplyByToken).mockResolvedValue(
      existingRow({ status: "failed", error: "rate_limited" }) as never,
    );

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "g1",
    });
    expect(deleteManualReply).toHaveBeenCalledWith("row1");
    expect(reserveManualReply).toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalled();
  });

  it("reconciles a pending token from the thread and returns the sent message", async () => {
    vi.mocked(findManualReplyByToken).mockResolvedValue(
      existingRow({ status: "pending" }) as never,
    );
    vi.mocked(getThreadMetadata).mockResolvedValue(
      threadMetadata([sentMessage]) as never,
    );

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "sent1",
      threadId: "t1",
      replayed: true,
    });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(updateManualReply).toHaveBeenCalledWith(
      "row1",
      expect.objectContaining({ status: "sent", gmailMessageId: "sent1" }),
    );
  });

  it("finds a retried reply whose Message-ID Gmail replaced", async () => {
    vi.mocked(findManualReplyByToken).mockResolvedValue(
      existingRow({ status: "unknown", sentAt: SENT_AT }) as never,
    );
    vi.mocked(findSentMessage).mockResolvedValue({ id: "sent3", threadId: "t1" });

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({ id: "sent3" });
    expect(findSentMessage).toHaveBeenCalledWith(
      "access-token",
      expect.objectContaining({
        to: "lead@example.com", subject: "Re: Hello", around: new Date(SENT_AT),
      }),
    );
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("returns the recorded result for an unknown token found in the thread", async () => {
    vi.mocked(findManualReplyByToken).mockResolvedValue(
      existingRow({ status: "unknown" }) as never,
    );
    vi.mocked(getThreadMetadata).mockResolvedValue(
      threadMetadata([sentMessage]) as never,
    );

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "sent1",
      threadId: "t1",
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("returns reply_send_failed when a failed row cannot be released", async () => {
    vi.mocked(findManualReplyByToken).mockResolvedValue(
      existingRow({ status: "failed" }) as never,
    );
    vi.mocked(deleteManualReply).mockRejectedValue(new Error("db down"));

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "reply_send_failed",
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("refuses an unconfirmed pending token instead of resending", async () => {
    vi.mocked(findManualReplyByToken).mockResolvedValue(
      existingRow({ status: "pending" }) as never,
    );
    vi.mocked(getThreadMetadata).mockResolvedValue(threadMetadata() as never);
    vi.mocked(findMessageByRfc822Id).mockResolvedValue(null);

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "reply_unknown",
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("returns the winner's result when a concurrent submission loses the reservation", async () => {
    vi.mocked(findManualReplyByToken)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(
        existingRow({ status: "sent", gmailMessageId: "g1", sentAt: SENT_AT }) as never,
      );
    vi.mocked(reserveManualReply).mockRejectedValue(new Error("duplicate key"));

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toEqual({
      id: "g1",
      threadId: "t1",
      date: SENT_AT,
      replayed: true,
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("refuses a concurrent submission whose row is still unconfirmed", async () => {
    vi.mocked(findManualReplyByToken)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingRow({ status: "pending" }) as never);
    vi.mocked(reserveManualReply).mockRejectedValue(new Error("duplicate key"));
    vi.mocked(getThreadMetadata).mockResolvedValue(threadMetadata() as never);

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "reply_unknown",
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

const ASSISTANT = "anna@acme.com";

/** The contact copies in an assistant, naming us and themselves twice over. */
function withAssistant() {
  const metadata = threadMetadata();
  const first = metadata.messages[0] as { headers: object };
  Object.assign(first.headers, {
    to: "Me <ME@example.com>",
    cc: `"Reyes, Anna" <Anna@acme.com>, lead@example.com, me@example.com`,
  });
  return metadata;
}

describe("sendReply recipients", () => {
  beforeEach(() => {
    vi.mocked(getThreadMetadata).mockResolvedValue(withAssistant() as never);
  });

  const sentTo = () => {
    const input = vi.mocked(buildMessage).mock.calls[0]?.[0];
    return { to: input?.to, cc: input?.cc };
  };

  it("sends a plain reply to the sender only", async () => {
    await sendReply("t1", BODY, TOKEN);
    expect(sentTo()).toEqual({ to: ["lead@example.com"], cc: [] });
  });

  it("sends reply all without our own address or duplicates", async () => {
    await sendReply("t1", BODY, TOKEN, {
      mode: "reply_all",
      shown: { to: ["lead@example.com"], cc: [ASSISTANT] },
    });
    expect(sentTo()).toEqual({ to: ["lead@example.com"], cc: [ASSISTANT] });
  });

  it("sends to one chosen participant", async () => {
    await sendReply("t1", BODY, TOKEN, {
      mode: "only",
      email: "Anna@acme.com",
    });
    expect(sentTo()).toEqual({ to: [ASSISTANT], cc: [] });
  });

  it.each(["stranger@evil.com", "me@example.com", "anna@acme.com\r\nBcc: x@y.z"])(
    "refuses %j, who cannot be replied to",
    async (email) => {
      await expect(
        sendReply("t1", BODY, TOKEN, { mode: "only", email }),
      ).rejects.toMatchObject({ code: "invalid_reply_recipient" });
      expect(reserveManualReply).not.toHaveBeenCalled();
      expect(sendMessage).not.toHaveBeenCalled();
    },
  );

  it("sends nothing when the shown recipients are out of date", async () => {
    await expect(
      sendReply("t1", BODY, TOKEN, {
        mode: "reply_all",
        shown: { to: ["lead@example.com"], cc: [] },
      }),
    ).rejects.toMatchObject({ code: "reply_recipients_changed" });
    expect(reserveManualReply).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("reconciles an ambiguous reply all by Message-ID, without resending", async () => {
    vi.mocked(sendMessage).mockRejectedValue(
      new GmailApiError("timeout", { status: 0 }),
    );
    vi.mocked(getThreadMetadata)
      .mockResolvedValueOnce(withAssistant() as never)
      .mockResolvedValueOnce(threadMetadata([sentMessage]) as never);

    await expect(
      sendReply("t1", BODY, TOKEN, { mode: "reply_all" }),
    ).resolves.toMatchObject({ id: "sent1" });
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("never resends an unconfirmed token under a different choice", async () => {
    vi.mocked(findManualReplyByToken).mockResolvedValue(
      existingRow({ status: "unknown" }) as never,
    );
    await expect(
      sendReply("t1", BODY, TOKEN, { mode: "only", email: ASSISTANT }),
    ).rejects.toMatchObject({ code: "reply_unknown" });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("gives the composer the options the send resolves", async () => {
    vi.mocked(getThread).mockResolvedValue({
      id: "t1",
      historyId: null,
      messages: [
        fullMessage({
          headers: { cc: "Anna <anna@acme.com>, me@example.com" },
        }),
      ],
    } as never);

    const view = await openThread("t1");
    expect(view.replyOptions?.participants).toEqual([
      { name: "Jordan Lee", email: "jordan@acme.com" },
      { name: "Anna", email: ASSISTANT },
    ]);
    expect(view.replyOptions?.replyAll.cc).toEqual([
      { name: "Anna", email: ASSISTANT },
    ]);
  });
});

describe("sendReply failure states", () => {
  it("pauses the mailbox and records a definite failure on auth", async () => {
    vi.mocked(sendMessage).mockRejectedValue(
      new GmailApiError("revoked", { status: 401, authError: true }),
    );

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "mailbox_not_active",
    });
    expect(setMailboxStatus).toHaveBeenCalledWith("mb1", "paused");
    expect(updateManualReply).toHaveBeenCalledWith(
      "row1",
      expect.objectContaining({ status: "failed" }),
    );
  });

  it("records a definite failure for a 429", async () => {
    vi.mocked(sendMessage).mockRejectedValue(
      new GmailApiError("rate limited", { status: 429 }),
    );

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "reply_send_failed",
    });
    expect(updateManualReply).toHaveBeenCalledWith(
      "row1",
      expect.objectContaining({
        status: "failed", gmailMessageId: null, error: "gmail_429",
      }),
    );
  });

  it("reconciles an ambiguous send from the thread and records it sent", async () => {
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

  it("falls back to the RFC 822 search", async () => {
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

  it("records unknown (not failed) when an ambiguous send cannot be confirmed", async () => {
    vi.mocked(sendMessage).mockRejectedValue(
      new GmailApiError("timeout", { status: 0 }),
    );
    vi.mocked(getThreadMetadata)
      .mockResolvedValueOnce(threadMetadata() as never)
      .mockResolvedValueOnce(threadMetadata() as never);
    vi.mocked(findMessageByRfc822Id).mockResolvedValue(null);

    await expect(sendReply("t1", BODY, TOKEN)).rejects.toMatchObject({
      code: "reply_unknown",
    });
    expect(updateManualReply).toHaveBeenCalledWith(
      "row1",
      expect.objectContaining({ status: "unknown", gmailMessageId: null }),
    );
  });

  it("records a successful send on the reserved row", async () => {
    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "g1",
    });
    expect(updateManualReply).toHaveBeenCalledWith(
      "row1",
      expect.objectContaining({ status: "sent", gmailMessageId: "g1" }),
    );
  });

  it("reserves the token before sending", async () => {
    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "g1",
    });
    expect(
      vi.mocked(reserveManualReply).mock.invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(sendMessage).mock.invocationCallOrder[0] ??
        Number.POSITIVE_INFINITY,
    );
  });

  it("still succeeds when the post-send row update fails", async () => {
    vi.mocked(updateManualReply).mockRejectedValue(new Error("db down"));

    await expect(sendReply("t1", BODY, TOKEN)).resolves.toMatchObject({
      id: "g1",
      threadId: "t1",
    });
  });
});

describe("openThread recipient", () => {
  it("skips a newer DSN and names the human sender", async () => {
    vi.mocked(getThread).mockResolvedValue({
      id: "t1",
      historyId: null,
      messages: [
        fullMessage(),
        fullMessage({
          id: "m2",
          headers: {
            from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>",
            to: "me@example.com",
            subject: "Delivery Status Notification",
            date: "Thu, 19 Nov 2026 11:00:00 +0000",
            "message-id": "<dsn@googlemail.com>",
          },
        }),
      ],
    } as never);

    const view = await openThread("t1");
    expect(view.recipient).toEqual({
      name: "Jordan Lee",
      email: "jordan@acme.com",
    });
  });

  it("uses the From name when Reply-To is empty", async () => {
    vi.mocked(getThread).mockResolvedValue({
      id: "t1",
      historyId: null,
      messages: [
        fullMessage({
          headers: { "reply-to": "" },
        }),
      ],
    } as never);

    const view = await openThread("t1");
    expect(view.recipient).toEqual({
      name: "Jordan Lee",
      email: "jordan@acme.com",
    });
  });

  it("maps a missing thread, auth failure, and transient failure", async () => {
    vi.mocked(getThread).mockRejectedValue(
      new GmailApiError("missing", { status: 404 }),
    );
    await expect(openThread("t1")).rejects.toMatchObject({
      code: "thread_not_found",
    });

    vi.mocked(getThread).mockRejectedValue(
      new GmailApiError("revoked", { status: 401, authError: true }),
    );
    await expect(openThread("t1")).rejects.toMatchObject({
      code: "mailbox_not_active",
    });
    expect(setMailboxStatus).toHaveBeenCalledWith("mb1", "paused");

    vi.mocked(getThread).mockRejectedValue(
      new GmailApiError("upstream", { status: 500 }),
    );
    await expect(openThread("t1")).rejects.toMatchObject({
      code: "thread_open_failed",
    });
  });
});

describe("openThread quoted replies", () => {
  function htmlMessage(id: string, html: string) {
    return fullMessage({
      id,
      payload: {
        mimeType: "text/html",
        headers: [],
        bodyData: Buffer.from(html).toString("base64"),
        parts: [],
      },
    });
  }

  it("shows a reply's own text and leaves an unquoted message intact", async () => {
    vi.mocked(getThread).mockResolvedValue({
      id: "t1",
      historyId: null,
      messages: [
        htmlMessage("m1", "<div>Opener</div>"),
        htmlMessage(
          "m2",
          '<div>Thanks!</div><div class="gmail_quote">' +
            '<div class="gmail_attr">On Wed, Dec 2, 2026 at 6:11 AM &lt;me@example.com&gt; wrote:</div>' +
            "<blockquote>Opener</blockquote></div>",
        ),
      ],
    } as never);

    const view = await openThread("t1");
    expect(view.messages[0]?.html).toBe("<div>Opener</div>");
    expect(view.messages[1]?.html).toBe("<div>Thanks!</div>");
  });
});
