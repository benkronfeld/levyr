import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/deepseek", () => ({
  generateWithTools: vi.fn(),
  isDeepseekConfigured: vi.fn(),
}));
vi.mock("@/lib/supabase/settings", () => ({ getSettings: vi.fn() }));
vi.mock("./tools", () => ({ chatTools: vi.fn(() => ({})) }));
vi.mock("./actions", () => ({ chatActions: vi.fn(() => ({})) }));

import { generateWithTools, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { getSettings } from "@/lib/supabase/settings";
import { currentUsageFeature } from "@/lib/usage/context";

import { CHAT_MAX_ANSWER_CHARS } from "./schema";
import { answerChat, ChatUnavailableError } from "./service";

const REQUEST = {
  messages: [{ role: "user" as const, content: "Where is Jane from?" }],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isDeepseekConfigured).mockReturnValue(true);
  vi.mocked(getSettings).mockResolvedValue({
    timezone: "America/New_York",
  } as Awaited<ReturnType<typeof getSettings>>);
});

describe("answerChat", () => {
  it("answers as the chatbox usage feature, with the local date", async () => {
    let feature = "";
    vi.mocked(generateWithTools).mockImplementation(async () => {
      feature = currentUsageFeature();
      return " Boston, MA. ";
    });

    await expect(
      answerChat(REQUEST, { now: new Date("2026-12-26T02:00:00Z") }),
    ).resolves.toEqual({ answer: "Boston, MA.", actions: [] });

    expect(feature).toBe("chatbox");
    const [input] = vi.mocked(generateWithTools).mock.calls[0];
    expect(input.messages).toEqual(REQUEST.messages);
    expect(input.instructions).toContain("Friday, December 25, 2026");
  });

  it("caps the answer so it can be sent back as history", async () => {
    vi.mocked(generateWithTools).mockResolvedValue(
      "a".repeat(CHAT_MAX_ANSWER_CHARS + 10),
    );

    const { answer } = await answerChat(REQUEST);

    expect(answer).toHaveLength(CHAT_MAX_ANSWER_CHARS);
  });

  it("returns follow-ups apart from the answer", async () => {
    vi.mocked(generateWithTools).mockResolvedValue(
      "Boston, MA.\n[[NEXT]]\nWho else is in Boston?",
    );

    await expect(answerChat(REQUEST)).resolves.toEqual({
      answer: "Boston, MA.",
      actions: [],
      suggestions: ["Who else is in Boston?"],
    });
  });

  it("does not call the model when DeepSeek is not configured", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(false);

    await expect(answerChat(REQUEST)).rejects.toBeInstanceOf(
      ChatUnavailableError,
    );
    expect(generateWithTools).not.toHaveBeenCalled();
  });
});
