/** M17 fault injection around the send call. Nothing here may ever send twice. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", async () => {
  const fake = await import("@/lib/testing/fake-backend");
  return { supabaseAdmin: () => fake.client };
});
vi.mock("@/lib/gmail/client", async () => (await import("@/lib/testing/fake-backend")).gmail);
vi.mock("@/lib/spike/access", () => ({ getMailboxAccess: vi.fn() }));
vi.mock("@/lib/health/record", () => ({ recordAppError: vi.fn() }));
vi.mock("@/lib/env", () => ({ pixelBaseUrl: () => null }));

import { reconcileStuckMessages, resumePendingAfterSend } from "@/lib/engine/reconcile";
import { sendClaimedMessage } from "@/lib/engine/send";
import { GmailApiError } from "@/lib/gmail/errors";
import { getMailboxAccess } from "@/lib/spike/access";
import {
  accept, addMail, claimed, client, enrollment, faults, followUps, gmail, message, reset,
  seedClaimedIntro, sentMail, tables,
} from "@/lib/testing/fake-backend";

// Tuesday 10:00 in New York.
const START = new Date("2026-11-10T15:00:00Z");
const later = (minutes: number) => vi.setSystemTime(new Date(Date.now() + minutes * 60_000));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  reset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getMailboxAccess).mockResolvedValue({
    accessToken: "token",
    mailbox: { signature: null },
  } as unknown as Awaited<ReturnType<typeof getMailboxAccess>>);
});

afterEach(() => vi.useRealTimers());

/** Gmail takes the email, then the response is lost. */
function loseResponse(status: number) {
  gmail.sendMessage.mockImplementation(async (_token: string, raw: string) => {
    accept(raw);
    throw new GmailApiError("lost", { status, retryable: status !== 408 });
  });
}

describe("failure after Gmail accepted the send", () => {
  it.each([
    ["timeout", 0],
    ["request timeout", 408],
    ["500", 500],
    ["503", 503],
  ])("a %s is looked up, marked sent, and never resent", async (_name, status) => {
    const claim = seedClaimedIntro();
    loseResponse(status);

    await expect(sendClaimedMessage(claim)).resolves.toMatchObject({ status: "sent" });

    later(30);
    await reconcileStuckMessages();
    await resumePendingAfterSend();

    expect(gmail.sendMessage).toHaveBeenCalledTimes(1);
    expect(sentMail()).toHaveLength(1);
    expect(message().status).toBe("sent");
    expect(followUps()).toHaveLength(1);
  });

  it("stays sending when the lookup also fails, then reconciles to sent", async () => {
    const claim = seedClaimedIntro();
    loseResponse(503);
    gmail.listRecentMessageIds.mockRejectedValueOnce(
      new GmailApiError("unavailable", { status: 503, retryable: true }),
    );

    await expect(sendClaimedMessage(claim)).resolves.toEqual({ status: "ambiguous" });
    expect(message().status).toBe("sending");
    expect(followUps()).toHaveLength(0);

    later(11);
    await expect(reconcileStuckMessages()).resolves.toMatchObject({ reconciled: 1 });
    later(11);
    await reconcileStuckMessages();
    await resumePendingAfterSend();

    expect(gmail.sendMessage).toHaveBeenCalledTimes(1);
    expect(message()).toMatchObject({ status: "sent", after_send_pending: false });
    expect(followUps()).toHaveLength(1);
    expect(enrollment().status).toBe("active");
  });

  it("is declared unconfirmed, not resent, when Gmail never shows it", async () => {
    const claim = seedClaimedIntro();
    gmail.sendMessage.mockRejectedValue(new GmailApiError("timeout", { status: 0 }));

    await expect(sendClaimedMessage(claim)).resolves.toEqual({ status: "ambiguous" });
    for (let tick = 0; tick < 5; tick += 1) {
      later(11);
      await reconcileStuckMessages();
    }

    expect(gmail.sendMessage).toHaveBeenCalledTimes(1);
    expect(message()).toMatchObject({ status: "failed", error: "send_unconfirmed" });
    expect(enrollment().status).toBe("stopped");
    expect(followUps()).toHaveLength(0);
  });

  it("recovers when saving the sent row fails", async () => {
    const claim = seedClaimedIntro();
    faults.write = (table, patch) =>
      table === "messages" && patch.status === "sent" ? { message: "db down" } : null;

    await expect(sendClaimedMessage(claim)).resolves.toMatchObject({ status: "sent" });
    expect(message().status).toBe("sending");
    expect(followUps()).toHaveLength(0);

    delete faults.write;
    later(11);
    await reconcileStuckMessages();

    expect(gmail.sendMessage).toHaveBeenCalledTimes(1);
    expect(message().status).toBe("sent");
    expect(followUps()).toHaveLength(1);
  });
});

describe("another tick resolved the row while this send was running", () => {
  it.each([
    ["an accepted send", null],
    ["a send whose response was lost", 503],
  ])("%s runs no after-send", async (_name, status) => {
    const claim = seedClaimedIntro();
    gmail.sendMessage.mockImplementation(async (_token: string, raw: string) => {
      const sent = accept(raw);
      Object.assign(message(), { status: "sent", sent_at: new Date().toISOString() });
      if (status !== null) throw new GmailApiError("lost", { status, retryable: true });
      return sent;
    });

    await expect(sendClaimedMessage(claim)).resolves.toMatchObject({ status: "sent" });

    expect(followUps()).toHaveLength(0);
  });
});

describe("a resume that overlaps the live send", () => {
  it("survives the Message-ID being replaced under it", async () => {
    seedClaimedIntro();
    Object.assign(message(), {
      status: "sent", sent_at: new Date().toISOString(), after_send_pending: true,
    });
    // The live send stores Gmail's id just after the resume read its batch:
    // the rotation stamp is the first thing that happens after that read.
    const rpc = client.rpc;
    vi.spyOn(client, "rpc").mockImplementationOnce(async (name, args) => {
      message().rfc822_message_id = "<real@mail.gmail.com>";
      return rpc(name, args);
    });

    await expect(resumePendingAfterSend()).resolves.toEqual({ resumed: 1, pending: 0 });

    expect(enrollment().status).toBe("active");
    expect(followUps()).toHaveLength(1);
  });
});

describe("crash between claim and send", () => {
  it("resolves the sending row without sending", async () => {
    seedClaimedIntro(); // the tick dies here

    for (let tick = 0; tick < 5; tick += 1) {
      later(11);
      await reconcileStuckMessages();
    }

    expect(gmail.sendMessage).not.toHaveBeenCalled();
    expect(message()).toMatchObject({ status: "failed", error: "send_unconfirmed" });
    expect(enrollment().status).toBe("stopped");
  });

  it("does not touch a row claimed moments ago", async () => {
    seedClaimedIntro();
    later(5);

    await expect(reconcileStuckMessages()).resolves.toEqual({ reconciled: 0, failed: 0, pending: 0 });
    expect(message().status).toBe("sending");
  });
});

describe("reply or bounce between claim and send", () => {
  /** A sent intro in a thread, with the follow-up now claimed. */
  function seedClaimedFollowUp() {
    seedClaimedIntro();
    const intro = addMail({
      headers: { to: "jane@acme.test", subject: "Hello there", from: "ben@sender.test" },
      labelIds: ["SENT"],
    });
    Object.assign(message(), {
      status: "sent", gmail_message_id: intro.id, thread_id: intro.threadId,
      sent_at: new Date().toISOString(), rendered_subject: "Hello there",
      rendered_body: "<p>Hi</p>",
    });
    tables.messages!.push({
      ...message(), id: "msg-2", step_id: "step-1", status: "sending", sent_at: null,
      gmail_message_id: null, thread_id: null, rfc822_message_id: "<two@sender.test>",
      rendered_subject: null, rendered_body: null,
    });
    return { claim: claimed("msg-2"), threadId: intro.threadId };
  }

  it("sends the follow-up when the thread is quiet", async () => {
    const { claim } = seedClaimedFollowUp();

    await expect(sendClaimedMessage(claim)).resolves.toMatchObject({ status: "sent" });
    expect(gmail.sendMessage).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["reply", { from: "jane@acme.test", subject: "Re: Hello there" }, "replied"],
    ["bounce", { from: "mailer-daemon@googlemail.com", subject: "Delivery failure" }, "bounced"],
  ])("a %s in the thread blocks the send", async (_name, headers, status) => {
    const { claim, threadId } = seedClaimedFollowUp();
    addMail({ threadId, headers });

    await expect(sendClaimedMessage(claim)).resolves.toMatchObject({ status: "failed" });

    expect(gmail.sendMessage).not.toHaveBeenCalled();
    expect(message("msg-2").status).toBe("cancelled");
    expect(enrollment().status).toBe(status);
  });

  it("checks earlier threads, not only the latest one", async () => {
    const { claim, threadId } = seedClaimedFollowUp();
    const second = addMail({ headers: { subject: "New subject" }, labelIds: ["SENT"] });
    tables.messages!.push({
      ...message(), id: "msg-other", step_id: "step-x", gmail_message_id: second.id,
      thread_id: second.threadId, sent_at: new Date(Date.now() + 1000).toISOString(),
    });
    addMail({ threadId, headers: { from: "jane@acme.test", subject: "Re: Hello there" } });

    await sendClaimedMessage(claim);

    expect(gmail.sendMessage).not.toHaveBeenCalled();
    expect(enrollment().status).toBe("replied");
  });

  it.each([429, 500, 0, 403])(
    "a thread read failing with %s requeues without sending or using an attempt",
    async (status) => {
      const { claim } = seedClaimedFollowUp();
      message("msg-2").attempts = 1;
      gmail.getThreadMetadata.mockRejectedValue(new GmailApiError("no", { status }));

      await expect(sendClaimedMessage(claim)).resolves.toEqual({
        status: "requeued", reason: "preflight_failed",
      });

      expect(gmail.sendMessage).not.toHaveBeenCalled();
      expect(message("msg-2")).toMatchObject({
        status: "scheduled", attempts: 0,
        next_attempt_at: new Date(START.getTime() + 5 * 60_000).toISOString(),
      });
      expect(enrollment().status).toBe("active");
    },
  );

  it("sends when the thread no longer exists", async () => {
    const { claim } = seedClaimedFollowUp();
    gmail.getThreadMetadata.mockRejectedValue(new GmailApiError("gone", { status: 404 }));

    await expect(sendClaimedMessage(claim)).resolves.toMatchObject({ status: "sent" });
  });

  it.each(["replied", "bounced", "stopped"])(
    "an enrollment the poll already marked %s blocks the send",
    async (status) => {
      const claim = seedClaimedIntro();
      enrollment().status = status;

      await sendClaimedMessage(claim);

      expect(gmail.sendMessage).not.toHaveBeenCalled();
      expect(message().status).toBe("cancelled");
      expect(enrollment().status).toBe(status);
    },
  );

  it.each([
    ["a permanent rejection", 400],
    ["exhausted retries", 429],
  ])("%s does not relabel a reply that landed during the send", async (_name, code) => {
    const claim = { ...seedClaimedIntro(), attempts: 3 };
    gmail.sendMessage.mockImplementation(async () => {
      enrollment().status = "replied"; // the poll ran while Gmail was answering
      throw new GmailApiError("rejected", { status: code });
    });

    await sendClaimedMessage(claim);

    expect(enrollment().status).toBe("replied");
  });
});

describe("stalled after_send_pending", () => {
  function seedStalled() {
    seedClaimedIntro();
    Object.assign(message(), {
      status: "sent", sent_at: new Date().toISOString(), after_send_pending: true,
    });
  }

  it("is resumed once", async () => {
    seedStalled();

    await expect(resumePendingAfterSend()).resolves.toEqual({ resumed: 1, pending: 0 });
    await expect(resumePendingAfterSend()).resolves.toEqual({ resumed: 0, pending: 0 });

    expect(followUps()).toHaveLength(1);
    expect(gmail.sendMessage).not.toHaveBeenCalled();
  });

  it("does not duplicate a follow-up queued before the crash", async () => {
    seedStalled();
    faults.write = (table, patch) =>
      table === "messages" && patch.after_send_pending === false ? { message: "crash" } : null;

    await expect(resumePendingAfterSend()).resolves.toEqual({ resumed: 0, pending: 1 });
    delete faults.write;
    await expect(resumePendingAfterSend()).resolves.toEqual({ resumed: 1, pending: 0 });

    expect(followUps()).toHaveLength(1);
  });

  it("queues nothing once the lead has replied", async () => {
    seedStalled();
    enrollment().status = "replied";

    await resumePendingAfterSend();

    expect(followUps()).toHaveLength(0);
    expect(message().after_send_pending).toBe(false);
    expect(enrollment().status).toBe("replied");
  });
});
