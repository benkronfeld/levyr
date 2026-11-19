import { describe, expect, it } from "vitest";

import {
  hasSubjectSource,
  resolveThreadPlan,
  type ThreadAnchor,
} from "./thread";

const ANCHOR: ThreadAnchor = {
  threadId: "thread-1",
  rfc822MessageId: "<abc@example.com>",
  renderedSubject: "Intro call",
};

function plan(position: number, anchor: ThreadAnchor | null = ANCHOR) {
  return resolveThreadPlan({
    stepPosition: position,
    templateSubject: null,
    subjectOverride: null,
    anchor,
  });
}

describe("hasSubjectSource", () => {
  it("is true when either the template or the override has a subject", () => {
    expect(
      hasSubjectSource({ templateSubject: "Hello", subjectOverride: null }),
    ).toBe(true);
    expect(
      hasSubjectSource({ templateSubject: null, subjectOverride: "Hello" }),
    ).toBe(true);
  });

  it("is false when both are missing or blank", () => {
    expect(
      hasSubjectSource({ templateSubject: null, subjectOverride: null }),
    ).toBe(false);
    expect(
      hasSubjectSource({ templateSubject: "   ", subjectOverride: "" }),
    ).toBe(false);
    expect(
      hasSubjectSource({ templateSubject: undefined, subjectOverride: undefined }),
    ).toBe(false);
  });
});

describe("resolveThreadPlan", () => {
  it("starts a new thread whenever the step supplies a subject", () => {
    expect(
      resolveThreadPlan({
        stepPosition: 1,
        templateSubject: "Hi {{first_name}}",
        subjectOverride: null,
        anchor: ANCHOR,
      }),
    ).toEqual({ mode: "new_thread" });
    expect(
      resolveThreadPlan({
        stepPosition: 1,
        templateSubject: null,
        subjectOverride: "Custom",
        anchor: ANCHOR,
      }),
    ).toEqual({ mode: "new_thread" });
  });

  it("replies in the latest sent thread for a blank follow-up", () => {
    expect(plan(1)).toEqual({
      mode: "reply",
      subject: "Intro call",
      threadId: "thread-1",
      inReplyTo: "<abc@example.com>",
      references: ["<abc@example.com>"],
    });
    expect(plan(3)).toMatchObject({ mode: "reply", threadId: "thread-1" });
  });

  it("requires an anchor with a thread id and a rendered subject", () => {
    expect(plan(1, null)).toEqual({ mode: "missing_anchor" });
    expect(plan(1, { ...ANCHOR, threadId: null })).toEqual({
      mode: "missing_anchor",
    });
    expect(plan(1, { ...ANCHOR, renderedSubject: null })).toEqual({
      mode: "missing_anchor",
    });
    expect(plan(1, { ...ANCHOR, renderedSubject: "   " })).toEqual({
      mode: "missing_anchor",
    });
  });

  it("threads by thread id alone when the RFC 822 id is missing", () => {
    expect(plan(1, { ...ANCHOR, rfc822MessageId: null })).toEqual({
      mode: "reply",
      subject: "Intro call",
      threadId: "thread-1",
      inReplyTo: null,
      references: [],
    });
  });

  it("never lets the opener inherit a subject", () => {
    expect(plan(0)).toEqual({ mode: "new_thread" });
  });

  it("trims the reused subject", () => {
    const result = plan(1, { ...ANCHOR, renderedSubject: "  Re: Intro  " });
    expect(result).toMatchObject({ mode: "reply", subject: "Re: Intro" });
  });
});
