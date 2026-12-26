import { describe, expect, it } from "vitest";

import { matchEnrollment } from "./match";
import type { EnrollmentCandidate, MatchEnrollmentInput } from "./types";

function candidate(
  overrides: Partial<EnrollmentCandidate> = {},
): EnrollmentCandidate {
  return {
    messageId: "message-1",
    enrollmentId: "enrollment-1",
    sequenceId: "sequence-1",
    threadId: "thread-1",
    rfc822MessageId: "<abc@example.com>",
    renderedSubject: "Quick question",
    sentAt: "2026-11-01T12:00:00.000Z",
    enrollmentStatus: "active",
    leadEmail: "lead@example.com",
    leadName: "Lead Person",
    ...overrides,
  };
}

function input(
  overrides: Partial<MatchEnrollmentInput> = {},
): MatchEnrollmentInput {
  return {
    kind: "reply",
    senderEmail: "someone-else@example.com",
    threadId: null,
    headers: {},
    snippet: "",
    subject: "",
    ...overrides,
  };
}

describe("matchEnrollment", () => {
  it("matches an identical thread id", () => {
    const hit = matchEnrollment(input({ threadId: "thread-1" }), [candidate()]);
    expect(hit?.enrollmentId).toBe("enrollment-1");
  });

  it("matches a candidate referenced by In-Reply-To", () => {
    const hit = matchEnrollment(
      input({ headers: { "in-reply-to": "<abc@example.com>" } }),
      [candidate()],
    );
    expect(hit?.messageId).toBe("message-1");
  });

  it("matches a candidate referenced by References", () => {
    const hit = matchEnrollment(
      input({ headers: { references: "<other@x> <abc@example.com>" } }),
      [candidate()],
    );
    expect(hit?.messageId).toBe("message-1");
  });

  it("matches the sender to the lead email, case-insensitively", () => {
    const hit = matchEnrollment(
      input({ senderEmail: "LEAD@Example.com" }),
      [candidate()],
    );
    expect(hit?.messageId).toBe("message-1");
  });

  it("matches any X-Failed-Recipients address to the lead email", () => {
    const hit = matchEnrollment(
      input({
        kind: "bounce",
        headers: { "x-failed-recipients": "nobody@example.org, lead@example.com" },
      }),
      [candidate()],
    );
    expect(hit?.messageId).toBe("message-1");
  });

  it("matches when the snippet contains the lead email", () => {
    const hit = matchEnrollment(
      input({
        kind: "bounce",
        snippet: "Your message to lead@example.com could not be delivered",
      }),
      [candidate()],
    );
    expect(hit?.messageId).toBe("message-1");
  });

  it("matches a normalized subject", () => {
    const hit = matchEnrollment(
      input({ subject: "RE: Fwd: Quick Question" }),
      [candidate({ renderedSubject: "Quick question" })],
    );
    expect(hit?.messageId).toBe("message-1");
  });

  it("never guesses a replying contact from the snippet or a bare subject", () => {
    const hit = matchEnrollment(
      input({
        senderEmail: "someone@elsewhere.test",
        snippet: "Have you tried lead@example.com?",
        subject: "Re: Quick question",
      }),
      [candidate()],
    );
    expect(hit).toBeNull();
  });

  it("needs one lead with that subject at the sender's domain", () => {
    const colleagues = [candidate(), candidate({ leadEmail: "other@example.com" })];
    expect(matchEnrollment(input({ subject: "Re: Quick question" }), colleagues)).toBeNull();
    expect(
      matchEnrollment(input({ senderEmail: "x@gmail.com", subject: "Re: Quick question" }), [
        candidate({ leadEmail: "lead@gmail.com" }),
      ]),
    ).toBeNull();
  });

  it("prefers the newest sentAt within a rule", () => {
    const older = candidate({
      messageId: "older",
      sentAt: "2026-10-01T12:00:00.000Z",
    });
    const newer = candidate({
      messageId: "newer",
      sentAt: "2026-11-10T12:00:00.000Z",
    });

    const hit = matchEnrollment(input({ threadId: "thread-1" }), [older, newer]);
    expect(hit?.messageId).toBe("newer");
  });

  it("uses the first matching rule even when a later rule has a newer candidate", () => {
    const threadHit = candidate({
      messageId: "thread-match",
      threadId: "thread-1",
      leadEmail: "other@example.com",
      sentAt: "2026-10-01T12:00:00.000Z",
    });
    const senderHit = candidate({
      messageId: "sender-match",
      threadId: "thread-2",
      leadEmail: "lead@example.com",
      sentAt: "2026-11-10T12:00:00.000Z",
    });

    const hit = matchEnrollment(
      input({ threadId: "thread-1", senderEmail: "lead@example.com" }),
      [threadHit, senderHit],
    );
    expect(hit?.messageId).toBe("thread-match");
  });

  it("returns null when nothing matches", () => {
    const hit = matchEnrollment(
      input({ threadId: "thread-9", senderEmail: "nobody@example.net" }),
      [candidate()],
    );
    expect(hit).toBeNull();
  });

  it("never matches own or ignored messages", () => {
    expect(matchEnrollment(input({ kind: "own", threadId: "thread-1" }), [candidate()])).toBeNull();
    expect(
      matchEnrollment(input({ kind: "ignore", threadId: "thread-1" }), [candidate()]),
    ).toBeNull();
  });

  it("returns null with no candidates", () => {
    expect(matchEnrollment(input({ threadId: "thread-1" }), [])).toBeNull();
  });
});
