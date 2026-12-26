/** M17 fault injection for the reply/bounce poll. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", async () => {
  const fake = await import("@/lib/testing/fake-backend");
  return { supabaseAdmin: () => fake.client };
});
vi.mock("@/lib/gmail/client", async () => (await import("@/lib/testing/fake-backend")).gmail);
vi.mock("@/lib/spike/access", () => ({ getMailboxAccess: vi.fn() }));
vi.mock("@/lib/health/record", () => ({ recordAppError: vi.fn() }));

import { GmailApiError } from "@/lib/gmail/errors";
import { getMailboxAccess } from "@/lib/spike/access";
import { checkMailbox } from "@/lib/spike/check-mailbox";
import {
  addMail, enrollment, gmail, message, reset, seedClaimedIntro, tables,
} from "@/lib/testing/fake-backend";

let replyRef: { id: string; threadId: string };

const mailbox = () => tables.mailboxes![0]!;
const events = () => tables.events ?? [];
const historyOf = (historyId: string) => ({
  historyId,
  records: [{ id: historyId, messages: [replyRef] }],
  messages: [replyRef],
});

beforeEach(() => {
  reset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getMailboxAccess).mockImplementation(
    async () =>
      ({ accessToken: "token", mailbox: { ...mailbox() } }) as unknown as Awaited<
        ReturnType<typeof getMailboxAccess>
      >,
  );
  seedClaimedIntro();
  Object.assign(message(), {
    status: "sent", sent_at: new Date().toISOString(), thread_id: "t-intro",
    gmail_message_id: "g-intro", rendered_subject: "Hello there",
  });
  tables.messages!.push({
    ...message(), id: "msg-2", step_id: "step-1", status: "scheduled", sent_at: null,
    gmail_message_id: null, thread_id: null,
  });
  const reply = addMail({
    threadId: "t-intro",
    headers: { from: "jane@acme.test", subject: "Re: Hello there" },
  });
  replyRef = { id: reply.id, threadId: reply.threadId };
});

function expectOneReply() {
  expect(events()).toHaveLength(1);
  expect(events()[0]).toMatchObject({ type: "reply", source_message_id: replyRef.id });
  expect(enrollment().status).toBe("replied");
  expect(message("msg-2").status).toBe("cancelled");
}

describe("duplicate delivery", () => {
  it("writes one event when the same message is delivered again", async () => {
    gmail.listHistory.mockImplementation(async () => ({
      historyId: "200",
      records: [
        { id: "150", messages: [replyRef] },
        { id: "200", messages: [replyRef] },
      ],
      messages: [replyRef],
    }));

    await expect(checkMailbox("mb")).resolves.toMatchObject({ applied: 1 });
    mailbox().history_id = "100"; // the cursor write was lost
    await expect(checkMailbox("mb")).resolves.toMatchObject({ applied: 0 });

    expectOneReply();
  });

  it("writes one event when two polls overlap", async () => {
    gmail.listHistory.mockImplementation(async () => historyOf("200"));

    const [first, second] = await Promise.all([checkMailbox("mb"), checkMailbox("mb")]);

    expect(first.applied + second.applied).toBe(1);
    expect(mailbox().history_id).toBe("200");
    expectOneReply();
  });
});

describe("expired history cursor", () => {
  beforeEach(() => {
    gmail.listHistory.mockRejectedValue(new GmailApiError("notFound", { status: 404 }));
    gmail.getProfile.mockResolvedValue({ emailAddress: "ben@sender.test", historyId: "900" });
    gmail.listRecentMessageRefs.mockImplementation(async () => ({ messages: [replyRef] }));
  });

  it("falls back to the sweep and resumes from a fresh cursor", async () => {
    await expect(checkMailbox("mb")).resolves.toMatchObject({
      expired: true, truncated: false, history_id: "900", applied: 1,
    });
    expect(mailbox().history_id).toBe("900");
    expectOneReply();

    gmail.listHistory.mockReset();
    gmail.listHistory.mockResolvedValue({ historyId: "950", records: [], messages: [] });
    await expect(checkMailbox("mb")).resolves.toMatchObject({ expired: false, history_id: "950" });
    expect(gmail.listHistory).toHaveBeenCalledWith("token", "900", undefined);
  });

  it("sweeps the whole match window, not only the last days", async () => {
    await checkMailbox("mb");

    const queries = gmail.listRecentMessageRefs.mock.calls.map((call) => call[1] as string);
    const after = Number(/after:(\d+)/.exec(queries[0]!)![1]);
    expect(Date.now() / 1000 - after).toBeGreaterThanOrEqual(60 * 86_400);
    expect(queries.some((query) => query.includes("from:(acme.test)"))).toBe(true);
    expect(queries.some((query) => query.includes("mailer-daemon"))).toBe(true);
  });

  it("keeps the old cursor when the sweep fails, so the next poll retries", async () => {
    gmail.listRecentMessageRefs.mockRejectedValueOnce(
      new GmailApiError("unavailable", { status: 503, retryable: true }),
    );

    await expect(checkMailbox("mb")).rejects.toThrow("unavailable");
    expect(mailbox().history_id).toBe("100");

    await checkMailbox("mb");
    expect(mailbox().history_id).toBe("900");
    expectOneReply();
  });

  it("keeps the old cursor when the sweep is truncated", async () => {
    gmail.listRecentMessageRefs.mockImplementation(async () => ({
      messages: [replyRef],
      nextPageToken: "more",
    }));

    await expect(checkMailbox("mb")).resolves.toMatchObject({
      truncated: true, history_id: "100",
    });
    expect(mailbox().history_id).toBe("100");
  });
});

describe("signals after the first", () => {
  beforeEach(() => {
    gmail.listHistory.mockImplementation(async () => historyOf("200"));
  });

  it.each(["stopped", "replied"])("records a reply on a %s enrollment", async (status) => {
    enrollment().status = status;

    await expect(checkMailbox("mb")).resolves.toMatchObject({ applied: 1 });
    expect(events()).toHaveLength(1);
    expect(enrollment().status).toBe(status);
  });

  /** The lead's old sequence is over and a newer one is running. */
  const startNewer = (createdAt: number) => {
    enrollment().status = "completed";
    tables.enrollments!.push({
      id: "enr-2", sequence_id: "seq", lead_id: "lead", status: "active", current_step: 0,
      created_at: new Date(createdAt).toISOString(),
    });
    Object.assign(message("msg-2"), { enrollment_id: "enr-2" });
  };

  it("ends the lead's newer active enrollment on a reply to an old one", async () => {
    startNewer(Date.now() - 60_000);

    await checkMailbox("mb");

    expect(tables.enrollments![1]!.status).toBe("replied");
    expect(message("msg-2").status).toBe("cancelled");
    expect(enrollment().status).toBe("completed");
  });

  it("leaves an enrollment started after the reply arrived", async () => {
    startNewer(Date.now() + 60_000);

    await checkMailbox("mb");

    expect(tables.enrollments![1]!.status).toBe("active");
  });

  it("matches a send older than 60 days while its enrollment is active", async () => {
    message().sent_at = new Date(Date.now() - 90 * 86_400_000).toISOString();

    await checkMailbox("mb");

    expectOneReply();
  });
});

describe("revoked access after the token was issued", () => {
  it("pauses the mailbox", async () => {
    gmail.listHistory.mockRejectedValue(
      new GmailApiError("revoked", { status: 401, authError: true }),
    );

    await expect(checkMailbox("mb")).rejects.toMatchObject({
      code: "invalid_grant", paused: true,
    });
    expect(mailbox().status).toBe("paused");
    expect(mailbox().history_id).toBe("100");
  });
});
