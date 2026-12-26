import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const { recordUsage } = vi.hoisted(() => ({ recordUsage: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/usage/record", () => ({ recordUsage }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("isDeepseekConfigured", () => {
  it("is false without a key and model", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    vi.stubEnv("DEEPSEEK_MODEL", "");
    vi.resetModules();

    const { isDeepseekConfigured } = await import("./deepseek");
    expect(isDeepseekConfigured()).toBe(false);
  });

  it("is true when both are set", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "test-key");
    vi.stubEnv("DEEPSEEK_MODEL", "test-model");
    vi.resetModules();

    const { isDeepseekConfigured } = await import("./deepseek");
    expect(isDeepseekConfigured()).toBe(true);
  });
});

describe("usage recording", () => {
  const PROMPT = "Tell me about Jane Doe <jane@acme.com>";
  const schema = z.object({ city: z.string() });

  /** A DeepSeek chat completion, so the SDK's real usage mapping runs. */
  function completion(content: string, finishReason = "stop"): Response {
    return Response.json({
      id: "1",
      created: 0,
      model: "test-model",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content },
          finish_reason: finishReason,
        },
      ],
      usage: {
        prompt_tokens: 120,
        completion_tokens: 30,
        total_tokens: 150,
        prompt_cache_hit_tokens: 100,
        prompt_cache_miss_tokens: 20,
      },
    });
  }

  const TOKENS = {
    provider: "deepseek",
    model: "test-model",
    inputTokens: 120,
    cachedInputTokens: 100,
    outputTokens: 30,
  };

  const NO_TOKENS = {
    ...TOKENS,
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
  };

  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("DEEPSEEK_API_KEY", "test-key");
    vi.stubEnv("DEEPSEEK_MODEL", "test-model");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    recordUsage.mockReset();
  });

  const input = { schema, instructions: "Extract.", prompt: PROMPT };

  it("records one ok request with its tokens and no text", async () => {
    fetchMock.mockResolvedValue(completion('{"city":"Boston"}'));
    const { generateJson } = await import("./deepseek");

    await expect(generateJson(input)).resolves.toEqual({ city: "Boston" });

    expect(recordUsage.mock.calls).toEqual([[{ ...TOKENS, outcome: "ok" }]]);
  });

  it("records plain text requests", async () => {
    fetchMock.mockResolvedValue(completion("A short bio."));
    const { generatePlainText } = await import("./deepseek");

    await expect(
      generatePlainText({ instructions: "Write.", prompt: PROMPT }),
    ).resolves.toBe("A short bio.");

    expect(recordUsage.mock.calls).toEqual([[{ ...TOKENS, outcome: "ok" }]]);
  });

  it.each([
    ["does not match the schema", completion('{"town":"Boston"}')],
    ["is not JSON", completion("Jane Doe lives in Boston")],
    ["was cut off", completion("", "length")],
  ])("keeps the tokens of an answer that %s", async (_label, response) => {
    fetchMock.mockResolvedValue(response);
    const { generateJson } = await import("./deepseek");

    await expect(generateJson(input)).rejects.toThrow();

    expect(recordUsage.mock.calls).toEqual([
      [{ ...TOKENS, outcome: "error" }],
    ]);
  });

  it("records a failed request without tokens", async () => {
    fetchMock.mockResolvedValue(new Response("nope", { status: 500 }));
    const { generatePlainText } = await import("./deepseek");

    await expect(
      generatePlainText({ instructions: "Write.", prompt: PROMPT }),
    ).rejects.toMatchObject({ kind: "unavailable" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(recordUsage.mock.calls).toEqual([
      [{ ...NO_TOKENS, outcome: "error" }],
    ]);
  });

  it("reports a reset connection as a network failure", async () => {
    fetchMock.mockRejectedValue(
      new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }),
    );
    const { generatePlainText } = await import("./deepseek");

    await expect(
      generatePlainText({ instructions: "Write.", prompt: PROMPT }),
    ).rejects.toMatchObject({ kind: "network", status: null });
  });

  it("records nothing when no request is sent", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    const { generateJson, generatePlainText } = await import("./deepseek");

    await expect(generateJson(input)).rejects.toThrow();
    await expect(
      generatePlainText({ instructions: "Write.", prompt: PROMPT }),
    ).rejects.toThrow();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(recordUsage).not.toHaveBeenCalled();
  });
});
