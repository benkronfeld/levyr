import { describe, expect, it } from "vitest";

import { createReplyDraft, reduceReplyDraft } from "./reply-draft";

const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";

describe("reply draft token lifecycle", () => {
  it("keeps the token when the body is edited", () => {
    const start = createReplyDraft(T1);
    const edited = reduceReplyDraft(start, {
      type: "edit",
      body: "<p>Hi</p>",
    });
    expect(edited.token).toBe(T1);
    expect(edited.body).toBe("<p>Hi</p>");
    expect(edited.resetKey).toBe(0);

    const editedAgain = reduceReplyDraft(edited, {
      type: "edit",
      body: "<p>Hi there</p>",
    });
    expect(editedAgain.token).toBe(T1);
  });

  it("rotates the token and clears the body only after a confirmed send", () => {
    const sent = reduceReplyDraft(createReplyDraft(T1), {
      type: "sent",
      token: T2,
    });
    expect(sent.token).toBe(T2);
    expect(sent.body).toBe("");
    expect(sent.resetKey).toBe(1);
  });

  it("rotates the token and clears the body on an explicit Start over", () => {
    const over = reduceReplyDraft(createReplyDraft(T1), {
      type: "startOver",
      token: T2,
    });
    expect(over.token).toBe(T2);
    expect(over.body).toBe("");
    expect(over.resetKey).toBe(1);
  });

  it("keeps one token across a failed attempt and subsequent edits", () => {
    let draft = createReplyDraft(T1);
    draft = reduceReplyDraft(draft, { type: "edit", body: "<p>First</p>" });
    // A failed/unknown send does not dispatch; the user edits and retries.
    draft = reduceReplyDraft(draft, { type: "edit", body: "<p>Second</p>" });
    expect(draft.token).toBe(T1);
    expect(draft.body).toBe("<p>Second</p>");
  });

  it("uses the token the caller generated on a rotating action", () => {
    const sent = reduceReplyDraft(createReplyDraft(T1), {
      type: "sent",
      token: T2,
    });
    expect(sent.token).toBe(T2);
  });
});
