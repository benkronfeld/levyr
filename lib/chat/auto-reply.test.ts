import { describe, expect, it } from "vitest";

import { AI_CONNECTION_FAILED, autoReply, isAiDown } from "./auto-reply";

describe("autoReply", () => {
  it("advises connecting an unconnected model", () => {
    expect(autoReply("claude", "unconnected")).toBe(
      "Connect Claude in Settings > Connections to chat with it.",
    );
  });

  it("says the connection failed", () => {
    expect(autoReply("claude", "failed")).toBe(AI_CONNECTION_FAILED);
  });

  it("stays quiet when the message can be taken or is still unknown", () => {
    expect(autoReply("demo", "demo")).toBeNull();
    expect(autoReply("claude", "connected")).toBeNull();
    expect(autoReply("claude", "checking")).toBeNull();
  });
});

describe("isAiDown", () => {
  it("matches only errors that mean the AI could not be reached", () => {
    expect(isAiDown({ error: "chat_unavailable" })).toBe(true);
    expect(isAiDown({ error: "chat_not_configured" })).toBe(true);
    expect(isAiDown({ error: "demo_credit_exhausted" })).toBe(false);
    expect(isAiDown({ error: "chat_timeout" })).toBe(false);
    expect(isAiDown(null)).toBe(false);
  });
});
