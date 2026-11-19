import { describe, expect, it } from "vitest";

import {
  buildReplyPlan,
  normalizeSubjectForReply,
  type ReplyThreadMessage,
} from "./reply";

function message(
  overrides: Partial<ReplyThreadMessage> = {},
): ReplyThreadMessage {
  return {
    id: "message-1",
    from: "Jordan Lee <jordan@acme.com>",
    replyTo: null,
    autoSubmitted: null,
    messageId: "<m1@acme.com>",
    inReplyTo: null,
    references: null,
    isOwn: false,
    ...overrides,
  };
}

function plan(
  messages: ReplyThreadMessage[],
  fallbackTo: string | null = null,
  fallbackSubject: string | null = "Quick question",
) {
  return buildReplyPlan({ messages, fallbackTo, fallbackSubject });
}

describe("buildReplyPlan recipient", () => {
  it("replies to the last inbound message in array order", () => {
    const result = plan([
      message({ id: "m1", from: "First <first@acme.com>" }),
      message({ id: "m2", from: "Second <second@acme.com>" }),
    ]);
    expect(result?.to).toBe("second@acme.com");
  });

  it("ignores own messages that come after the inbound reply", () => {
    const result = plan([
      message({ id: "m1", from: "Jordan <jordan@acme.com>" }),
      message({
        id: "m2",
        from: "Ben <ben@gatherer.test>",
        isOwn: true,
      }),
    ]);
    expect(result?.to).toBe("jordan@acme.com");
  });

  it("prefers the anchor's Reply-To over its From address", () => {
    const result = plan([
      message({
        from: "Jordan Lee <jordan@acme.com>",
        replyTo: "Replies <replies@acme.com>",
      }),
    ]);
    expect(result?.to).toBe("replies@acme.com");
  });

  it.each(["", "   ", "<>", "not an address"])(
    "falls back to From when Reply-To is unusable (%s)",
    (replyTo) => {
      const result = plan(
        [message({ from: "Jordan Lee <jordan@acme.com>", replyTo })],
        "stored@acme.com",
      );
      expect(result?.to).toBe("jordan@acme.com");
    },
  );

  it("skips a mailer-daemon delivery notice and anchors on the human message", () => {
    const result = plan([
      message({ id: "m1", from: "Jordan <jordan@acme.com>" }),
      message({
        id: "m2",
        from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>",
      }),
    ]);
    expect(result?.to).toBe("jordan@acme.com");
    expect(result?.inReplyTo).toBe("<m1@acme.com>");
  });

  it("skips a no-reply sender", () => {
    const result = plan([
      message({ id: "m1", from: "Jordan <jordan@acme.com>", messageId: "<m1@acme.com>" }),
      message({
        id: "m2",
        from: "Notifications <no-reply@acme.com>",
        messageId: "<notice@acme.com>",
      }),
    ]);
    expect(result?.inReplyTo).toBe("<m1@acme.com>");
  });

  it("skips an auto-submitted responder", () => {
    const result = plan([
      message({
        id: "m1",
        from: "Jordan <jordan@acme.com>",
        messageId: "<m1@acme.com>",
      }),
      message({
        id: "m2",
        from: "Jordan <jordan@acme.com>",
        messageId: "<vacation@acme.com>",
        autoSubmitted: "auto-replied",
      }),
    ]);
    expect(result?.inReplyTo).toBe("<m1@acme.com>");
  });

  it("falls back when the only inbound message is a delivery notice", () => {
    const result = plan(
      [message({ from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>" })],
      "lead@acme.com",
    );
    expect(result?.to).toBe("lead@acme.com");
  });

  it("falls back to the stored recipient when every message is ours", () => {
    const result = plan(
      [message({ isOwn: true, from: "Ben <ben@gatherer.test>" })],
      "  Jordan@Acme.com ",
    );
    expect(result?.to).toBe("jordan@acme.com");
  });

  it("falls back when the anchor's From header has no address", () => {
    const result = plan([message({ from: "not an email" })], "lead@acme.com");
    expect(result?.to).toBe("lead@acme.com");
  });

  it("returns null when neither the anchor nor the fallback resolves", () => {
    expect(plan([message({ from: "not an email" })], "also not an email")).toBeNull();
  });

  it("returns null when there are no messages and no fallback", () => {
    expect(plan([], null)).toBeNull();
  });

  it("uses the fallback recipient when there are no messages at all", () => {
    expect(plan([], "lead@acme.com")?.to).toBe("lead@acme.com");
  });
});

describe("buildReplyPlan subject", () => {
  it("adds exactly one Re: prefix", () => {
    expect(plan([message()])?.subject).toBe("Re: Quick question");
  });

  it("collapses repeated Re: prefixes", () => {
    expect(plan([message()], null, "Re: Re: Re: Quick question")?.subject).toBe(
      "Re: Quick question",
    );
  });

  it("handles RE: and re: case variants", () => {
    expect(plan([message()], null, "RE: Quick question")?.subject).toBe(
      "Re: Quick question",
    );
    expect(plan([message()], null, "re: Quick question")?.subject).toBe(
      "Re: Quick question",
    );
  });

  it("handles Re : with a space before the colon", () => {
    expect(plan([message()], null, "Re : Quick question")?.subject).toBe(
      "Re: Quick question",
    );
  });

  it("strips Fwd: and Fw: prefixes with the Re: prefixes", () => {
    expect(plan([message()], null, "Fwd: Quick question")?.subject).toBe(
      "Re: Quick question",
    );
    expect(
      plan([message()], null, "RE: Fwd: Fw : Quick question")?.subject,
    ).toBe("Re: Quick question");
  });

  it("strips mixed repeated prefixes with whitespace", () => {
    expect(plan([message()], null, "RE : re:  Quick question")?.subject).toBe(
      "Re: Quick question",
    );
  });

  it("uses Re: when the fallback subject is blank", () => {
    expect(plan([message()], null, "   ")?.subject).toBe("Re:");
  });

  it("uses Re: when the fallback subject is null", () => {
    expect(plan([message()], null, null)?.subject).toBe("Re:");
  });

  it("caps the result at 250 characters", () => {
    const result = plan([message()], null, "x".repeat(300));
    expect(result?.subject).toHaveLength(250);
    expect(result?.subject.startsWith("Re: x")).toBe(true);
  });
});

describe("buildReplyPlan threading headers", () => {
  it("sets In-Reply-To from the anchor's Message-ID", () => {
    expect(plan([message({ messageId: "<anchor@acme.com>" })])?.inReplyTo).toBe(
      "<anchor@acme.com>",
    );
  });

  it("uses the anchor's Message-ID, not a later own message's", () => {
    const result = plan([
      message({ id: "m1", messageId: "<inbound@acme.com>" }),
      message({ id: "m2", messageId: "<ours@acme.com>", isOwn: true }),
    ]);
    expect(result?.inReplyTo).toBe("<inbound@acme.com>");
  });

  it("leaves In-Reply-To null when the anchor has no Message-ID", () => {
    expect(plan([message({ messageId: null })])?.inReplyTo).toBeNull();
  });

  it("merges the anchor's References chain with its Message-ID", () => {
    const result = plan([
      message({
        messageId: "<three@acme.com>",
        references: "<one@acme.com> <two@acme.com>",
      }),
    ]);
    expect(result?.references).toEqual([
      "<one@acme.com>",
      "<two@acme.com>",
      "<three@acme.com>",
    ]);
  });

  it("de-duplicates References preserving first-seen order", () => {
    const result = plan([
      message({
        messageId: "<two@acme.com>",
        references: "<one@acme.com> <two@acme.com> <one@acme.com>",
      }),
    ]);
    expect(result?.references).toEqual(["<one@acme.com>", "<two@acme.com>"]);
  });

  it("keeps only the newest 20 references", () => {
    const ids = Array.from({ length: 25 }, (_, index) => `<m${index}@acme.com>`);
    const result = plan([
      message({
        messageId: ids[24],
        references: ids.slice(0, 24).join(" "),
      }),
    ]);

    expect(result?.references).toHaveLength(20);
    expect(result?.references).toEqual(ids.slice(5));
  });

  it("returns an empty References list when there is nothing to carry", () => {
    expect(plan([message({ messageId: null, references: null })])?.references).toEqual(
      [],
    );
  });

  it("tolerates malformed message entries without throwing", () => {
    const malformed = [
      null,
      { isOwn: false, from: undefined, messageId: 7, references: [] },
    ] as unknown as ReplyThreadMessage[];

    expect(() => plan(malformed, "lead@acme.com")).not.toThrow();
    expect(plan(malformed, "lead@acme.com")?.to).toBe("lead@acme.com");
  });
});

describe("normalizeSubjectForReply", () => {
  it("strips repeated Re: prefixes", () => {
    expect(normalizeSubjectForReply("Re: Re: Re: Hello")).toBe("Hello");
  });

  it("strips case variants and spaced colons", () => {
    expect(normalizeSubjectForReply("RE : re: Hello")).toBe("Hello");
  });

  it("strips Fwd: and Fw: prefixes", () => {
    expect(normalizeSubjectForReply("Fwd: Hello")).toBe("Hello");
    expect(normalizeSubjectForReply("Fw : Fwd: Hello")).toBe("Hello");
  });

  it("returns null for a blank subject", () => {
    expect(normalizeSubjectForReply("   ")).toBeNull();
  });

  it("returns null for null and undefined", () => {
    expect(normalizeSubjectForReply(null)).toBeNull();
    expect(normalizeSubjectForReply(undefined)).toBeNull();
  });

  it("returns null when the subject is only Re: prefixes", () => {
    expect(normalizeSubjectForReply("Re: Re:")).toBeNull();
  });

  it("does not strip a word that merely starts with re", () => {
    expect(normalizeSubjectForReply("Regarding your note")).toBe(
      "Regarding your note",
    );
  });
});
