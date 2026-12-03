import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/ai/deepseek", () => ({
  AiProviderError: class AiProviderError extends Error {
    readonly kind: string;

    constructor(kind: string) {
      super(kind);
      this.kind = kind;
    }
  },
  generateJson: vi.fn(),
  isDeepseekConfigured: vi.fn(),
}));

import {
  AiProviderError,
  generateJson,
  isDeepseekConfigured,
} from "@/lib/ai/deepseek";

import { checkWriting } from "./service";

const INPUT = {
  subject: "Quick question",
  body: "<p>Hi {{first_name|there}}, I wanted to chat.</p>",
  tone: "formal" as const,
};

const REWRITE = {
  subject: "Quick question",
  body: "<p>Hello {{first_name|there}}, I would like to chat.</p>",
};

describe("checkWriting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("fails before any paid call when DeepSeek is not configured", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(false);

    await expect(checkWriting(INPUT)).resolves.toEqual({
      status: "failed",
      reason: "not_configured",
    });
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("returns the guarded rewrite on a valid model answer", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(true);
    vi.mocked(generateJson).mockResolvedValue(REWRITE);

    await expect(checkWriting(INPUT)).resolves.toEqual({
      status: "ok",
      subject: REWRITE.subject,
      body: REWRITE.body,
    });
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(generateJson).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0.3 }),
    );
  });

  it("degrades a provider failure to model_failed", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(true);
    vi.mocked(generateJson).mockRejectedValue(new AiProviderError("timeout"));

    await expect(checkWriting(INPUT)).resolves.toEqual({
      status: "failed",
      reason: "model_failed",
    });
    expect(generateJson).toHaveBeenCalledTimes(1);
  });

  it("rejects a rewrite that changed the markup", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(true);
    vi.mocked(generateJson).mockResolvedValue({
      subject: "Quick question",
      body: "<p>Hello <strong>{{first_name|there}}</strong>, I would like to chat.</p>",
    });

    const outcome = await checkWriting(INPUT);

    expect(outcome.status).toBe("rejected");
    if (outcome.status === "rejected") {
      expect(outcome.issues.map((issue) => issue.code)).toContain(
        "tag_mismatch",
      );
    }
  });

  it("never logs the email's text", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(true);
    vi.mocked(generateJson).mockResolvedValue({
      subject: "Quick question",
      body: "<p>Hello <strong>{{first_name|there}}</strong>, I would like to chat.</p>",
    });

    await checkWriting(INPUT);

    const logged = vi
      .mocked(console.error)
      .mock.calls.flat()
      .map((value) => String(value))
      .join(" ");
    expect(logged).not.toContain("Quick question");
    expect(logged).not.toContain("I wanted to chat");
  });
});
