import { describe, expect, it } from "vitest";

import { classifyMessage, parseAddress } from "./classify";
import type { GmailMessageMeta } from "./types";

function message(overrides: Partial<GmailMessageMeta> = {}): GmailMessageMeta {
  return {
    id: "msg-1",
    threadId: "thread-1",
    labelIds: [],
    snippet: "",
    headers: {},
    ...overrides,
  };
}

function classify(
  overrides: Partial<GmailMessageMeta> = {},
  options: {
    ownMessageIds?: string[];
    mailboxAddresses?: string[];
    knownThreadIds?: string[];
  } = {},
) {
  return classifyMessage({
    message: message(overrides),
    ownMessageIds: new Set(options.ownMessageIds ?? []),
    mailboxAddresses: new Set(options.mailboxAddresses ?? []),
    knownThreadIds: new Set(options.knownThreadIds ?? []),
  });
}

const OTHER = "friend@example.com";

describe("parseAddress", () => {
  it("parses a display-name address and lowercases it", () => {
    expect(parseAddress('"Ben Kronfeld" <Ben@Example.COM>')).toBe("ben@example.com");
  });

  it("parses angle brackets without a display name", () => {
    expect(parseAddress("<foo@bar.com>")).toBe("foo@bar.com");
  });

  it("parses a bare address", () => {
    expect(parseAddress("foo@bar.com")).toBe("foo@bar.com");
  });

  it("parses an address followed by a comment", () => {
    expect(parseAddress("foo@bar.com (Foo Bar)")).toBe("foo@bar.com");
  });

  it("parses a quoted display name containing a comma", () => {
    expect(parseAddress('"Doe, Jane" <jane@example.com>')).toBe("jane@example.com");
  });

  it("returns null for missing, empty, or malformed values", () => {
    expect(parseAddress(undefined)).toBeNull();
    expect(parseAddress(null)).toBeNull();
    expect(parseAddress("")).toBeNull();
    expect(parseAddress("   ")).toBeNull();
    expect(parseAddress("Not an address")).toBeNull();
    expect(parseAddress("<not-an-email>")).toBeNull();
  });
});

describe("classifyMessage precedence", () => {
  it("classifies the SENT label as own", () => {
    const result = classify({
      labelIds: ["SENT"],
      headers: { from: `Ben <ben@example.com>`, subject: "Re: hello" },
      snippet: "unsubscribe me",
    });
    expect(result.kind).toBe("own");
    expect(result.matchedRule).toBe("own.sent_label");
    expect(result.senderEmail).toBe("ben@example.com");
  });

  it("classifies a known own message id as own", () => {
    const result = classify(
      { id: "msg-own", headers: { from: OTHER, subject: "Re: hi" } },
      { ownMessageIds: ["msg-own"] },
    );
    expect(result.kind).toBe("own");
    expect(result.matchedRule).toBe("own.message_id");
  });

  it("classifies a sender in our mailbox set as own", () => {
    const result = classify(
      { headers: { from: "Ben <BEN@Example.com>" } },
      { mailboxAddresses: ["ben@example.com"] },
    );
    expect(result.kind).toBe("own");
    expect(result.matchedRule).toBe("own.mailbox_address");
  });

  it("prefers own over reply for our own Re: message", () => {
    const result = classify(
      {
        labelIds: ["SENT"],
        headers: {
          from: "ben@example.com",
          subject: "Re: hello",
          "in-reply-to": "<abc@mail>",
        },
      },
      { knownThreadIds: ["thread-1"] },
    );
    expect(result.kind).toBe("own");
  });
});

describe("classifyMessage bounces", () => {
  it("detects mailer-daemon", () => {
    const result = classify({
      headers: { from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>" },
    });
    expect(result.kind).toBe("bounce");
    expect(result.matchedRule).toBe("bounce.mailer_daemon");
  });

  it("detects postmaster", () => {
    const result = classify({ headers: { from: "postmaster@example.com" } });
    expect(result.kind).toBe("bounce");
  });

  it("detects the mail delivery subsystem display name", () => {
    const result = classify({
      headers: { from: '"Mail Delivery Subsystem" <daemon@relay.example.com>' },
    });
    expect(result.kind).toBe("bounce");
  });

  it("detects x-failed-recipients", () => {
    const result = classify({
      headers: { from: OTHER, "x-failed-recipients": "nobody@example.com" },
    });
    expect(result.kind).toBe("bounce");
    expect(result.matchedRule).toBe("bounce.failed_recipients");
  });

  it("does not treat a vacation auto-reply as a bounce", () => {
    const auto = classify({
      headers: { from: OTHER, "auto-submitted": "auto-replied", subject: "Out of office" },
    });
    expect(auto.kind).not.toBe("bounce");
    expect(auto.kind).toBe("ignore");
    expect(auto.matchedRule).toBe("auto.auto_submitted");
  });

  it("does not count a vacation auto-reply in a known thread as a human reply", () => {
    const auto = classify(
      {
        headers: {
          from: OTHER,
          "auto-submitted": "auto-replied",
          subject: "Re: Quick question",
          "in-reply-to": "<abc@mail>",
        },
      },
      { knownThreadIds: ["thread-1"] },
    );
    expect(auto.kind).toBe("ignore");
  });

  it("still treats a mailer-daemon message with Auto-Submitted as bounce", () => {
    const bounce = classify({
      headers: {
        from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>",
        "auto-submitted": "auto-replied",
        subject: "Delivery Status Notification (Failure)",
      },
    });
    expect(bounce.kind).toBe("bounce");
  });

  it("detects a delivery-status multipart/report", () => {
    const result = classify({
      headers: {
        from: OTHER,
        "content-type": 'multipart/report; report-type=delivery-status; boundary="x"',
      },
    });
    expect(result.kind).toBe("bounce");
    expect(result.matchedRule).toBe("bounce.multipart_report");
  });

  it("does not treat a read receipt multipart/report as a bounce", () => {
    const result = classify({
      headers: {
        from: OTHER,
        "content-type": 'multipart/report; report-type=display-notification; boundary="x"',
      },
    });
    expect(result.kind).not.toBe("bounce");
  });

  it.each([
    "Delivery Status Notification (Failure)",
    "Undeliverable: hello",
    "Delivery has failed to these recipients",
    "Delivery failed",
    "Failure Notice",
    "Returned mail: see transcript",
    "Mail delivery failed",
  ])("detects the bounce subject %s", (subject) => {
    const result = classify({ headers: { from: OTHER, subject } });
    expect(result.kind).toBe("bounce");
    expect(result.matchedRule).toBe("bounce.subject");
  });

  it("keeps a bounce inside a known thread as bounce", () => {
    const result = classify(
      {
        headers: {
          from: OTHER,
          subject: "Re: Delivery Status Notification (Failure)",
          "in-reply-to": "<abc@mail>",
        },
      },
      { knownThreadIds: ["thread-1"] },
    );
    expect(result.kind).toBe("bounce");
  });

  it("prefers bounce over unsubscribe", () => {
    const result = classify({
      headers: {
        from: OTHER,
        subject: "Delivery Status Notification (Failure)",
        "content-type": "multipart/report",
      },
      snippet: "Please unsubscribe me",
    });
    expect(result.kind).toBe("bounce");
  });
});

describe("classifyMessage unsubscribes", () => {
  it.each(["unsubscribe", "opt-out", "opt out", "remove me", "do not email", "take me off"])(
    "detects the opt-out keyword %s in the subject",
    (keyword) => {
      const result = classify({ headers: { from: OTHER, subject: `Please ${keyword}` } });
      expect(result.kind).toBe("unsubscribe");
      expect(result.matchedRule).toBe("unsubscribe.subject");
    },
  );

  it("matches opt-out keywords case-insensitively", () => {
    const result = classify({ headers: { from: OTHER, subject: "UNSUBSCRIBE" } });
    expect(result.kind).toBe("unsubscribe");
  });

  it("detects opt-out language in the snippet", () => {
    const result = classify({
      headers: { from: OTHER, subject: "Thanks" },
      snippet: "Sure, please remove me from your list.",
    });
    expect(result.kind).toBe("unsubscribe");
    expect(result.matchedRule).toBe("unsubscribe.snippet");
  });

  it("treats a bare 'stop' as an opt-out", () => {
    const result = classify({ headers: { from: OTHER, subject: "stop" } });
    expect(result.kind).toBe("unsubscribe");
    expect(result.matchedRule).toBe("unsubscribe.subject");
  });

  it("treats 'please stop emailing me' as an opt-out", () => {
    const result = classify({
      headers: { from: OTHER, subject: "Re: hello" },
      snippet: "please stop emailing me",
    });
    expect(result.kind).toBe("unsubscribe");
    expect(result.matchedRule).toBe("unsubscribe.snippet");
  });

  it("does not treat 'stop by the office' as an opt-out", () => {
    const result = classify({
      headers: { from: OTHER, subject: "I'll stop by the office" },
    });
    expect(result.kind).toBe("ignore");
  });

  it.each(["nonstop", "unstoppable"])(
    "does not treat the %s substring as an opt-out",
    (word) => {
      const result = classify({ headers: { from: OTHER, subject: word } });
      expect(result.kind).toBe("ignore");
    },
  );

  it("keeps Auto-Submitted ahead of a stop keyword", () => {
    const result = classify({
      headers: {
        from: OTHER,
        subject: "stop",
        "auto-submitted": "auto-replied",
      },
    });
    expect(result.kind).toBe("ignore");
    expect(result.matchedRule).toBe("auto.auto_submitted");
  });
});

describe("classifyMessage replies", () => {
  it("detects threading headers", () => {
    const result = classify({
      headers: { from: OTHER, subject: "Hello", "in-reply-to": "<abc@mail>" },
    });
    expect(result.kind).toBe("reply");
    expect(result.matchedRule).toBe("reply.headers");
  });

  it("detects the references header", () => {
    const result = classify({
      headers: { from: OTHER, references: "<abc@mail>" },
    });
    expect(result.kind).toBe("reply");
    expect(result.matchedRule).toBe("reply.headers");
  });

  it("detects a Re: subject case-insensitively", () => {
    const result = classify({ headers: { from: OTHER, subject: "  rE: Hello" } });
    expect(result.kind).toBe("reply");
    expect(result.matchedRule).toBe("reply.subject");
  });

  it("detects a known thread", () => {
    const result = classify(
      { headers: { from: OTHER, subject: "Hello" } },
      { knownThreadIds: ["thread-1"] },
    );
    expect(result.kind).toBe("reply");
    expect(result.matchedRule).toBe("reply.thread");
  });

  it("returns ignore when nothing matches", () => {
    const result = classify({ headers: { from: OTHER, subject: "Weekly newsletter" } });
    expect(result.kind).toBe("ignore");
    expect(result.matchedRule).toBe("ignore");
    expect(result.senderEmail).toBe(OTHER);
  });

  it("handles missing headers without throwing", () => {
    const result = classify();
    expect(result.kind).toBe("ignore");
    expect(result.senderEmail).toBeNull();
  });

  it("reads header names case-insensitively", () => {
    const result = classify({
      headers: { From: OTHER, Subject: "Re: hello" },
    });
    expect(result.kind).toBe("reply");
  });
});
