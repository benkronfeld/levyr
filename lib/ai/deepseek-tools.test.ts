import { tool } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const { recordUsage } = vi.hoisted(() => ({ recordUsage: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/usage/record", () => ({ recordUsage }));

const fetchMock = vi.fn();

function completion(message: object, finishReason: string): Response {
  return Response.json({
    id: "1",
    created: 0,
    model: "test-model",
    choices: [{ index: 0, message, finish_reason: finishReason }],
    usage: {
      prompt_tokens: 120,
      completion_tokens: 30,
      total_tokens: 150,
      prompt_cache_hit_tokens: 100,
      prompt_cache_miss_tokens: 20,
    },
  });
}

const callsTool = () =>
  completion(
    {
      role: "assistant",
      content: "",
      tool_calls: [
        {
          id: "call-1",
          type: "function",
          function: { name: "lookup", arguments: "{}" },
        },
      ],
    },
    "tool_calls",
  );

const says = (content: string) =>
  completion({ role: "assistant", content }, "stop");

const TOKENS = {
  provider: "deepseek",
  model: "test-model",
  inputTokens: 120,
  cachedInputTokens: 100,
  outputTokens: 30,
};

const execute = vi.fn(async () => ({ city: "Boston" }));

const input = {
  instructions: "Answer.",
  messages: [{ role: "user" as const, content: "Where is Jane from?" }],
  tools: { lookup: tool({ inputSchema: z.object({}), execute }) },
};

function requestBody(call: number): { tool_choice?: string } {
  return JSON.parse(fetchMock.mock.calls[call][1].body as string) as {
    tool_choice?: string;
  };
}

beforeEach(() => {
  vi.stubEnv("DEEPSEEK_API_KEY", "test-key");
  vi.stubEnv("DEEPSEEK_MODEL", "test-model");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  recordUsage.mockReset();
  execute.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("generateWithTools", () => {
  it("runs a tool, answers, and records each model request", async () => {
    fetchMock
      .mockResolvedValueOnce(callsTool())
      .mockResolvedValueOnce(says("Boston."));
    const { generateWithTools } = await import("./deepseek");

    await expect(generateWithTools(input)).resolves.toBe("Boston.");

    expect(execute).toHaveBeenCalledTimes(1);
    expect(recordUsage.mock.calls).toEqual([
      [{ ...TOKENS, outcome: "ok" }],
      [{ ...TOKENS, outcome: "ok" }],
    ]);
  });

  it("keeps earlier rows and records a failed request once", async () => {
    fetchMock
      .mockResolvedValueOnce(callsTool())
      .mockResolvedValueOnce(new Response("nope", { status: 500 }));
    const { generateWithTools } = await import("./deepseek");

    await expect(generateWithTools(input)).rejects.toMatchObject({
      kind: "unavailable",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(recordUsage.mock.calls).toEqual([
      [{ ...TOKENS, outcome: "ok" }],
      [
        {
          ...TOKENS,
          inputTokens: 0,
          cachedInputTokens: 0,
          outputTokens: 0,
          outcome: "error",
        },
      ],
    ]);
  });

  it("stops at the step limit with tools turned off on the last step", async () => {
    fetchMock
      .mockResolvedValueOnce(callsTool())
      .mockResolvedValueOnce(callsTool())
      .mockResolvedValueOnce(says("Done."));
    const { generateWithTools } = await import("./deepseek");

    await expect(
      generateWithTools({ ...input, maxSteps: 3 }),
    ).resolves.toBe("Done.");

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(requestBody(1).tool_choice).not.toBe("none");
    expect(requestBody(2).tool_choice).toBe("none");
  });

  it("records nothing when no key is configured", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    const { generateWithTools } = await import("./deepseek");

    await expect(generateWithTools(input)).rejects.toThrow();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(recordUsage).not.toHaveBeenCalled();
  });
});

describe("generateWithTools ceilings", () => {
  it("sends the output cap and reports each step's usage", async () => {
    const sent: unknown[] = [];
    fetchMock.mockImplementation(async (_url, init) => {
      sent.push(JSON.parse(String(init.body)));
      return says("Done.");
    });
    const onUsage = vi.fn();
    const { generateWithTools } = await import("./deepseek");

    await generateWithTools({ ...input, maxOutputTokens: 77, onUsage });

    expect(sent[0]).toMatchObject({ max_tokens: 77 });
    expect(onUsage).toHaveBeenCalledTimes(1);
    expect(onUsage.mock.calls[0]?.[0]).toMatchObject({ inputTokens: 120 });
  });

  it("never sends a step larger than the input limit", async () => {
    const { generateWithTools } = await import("./deepseek");
    await expect(
      generateWithTools({ ...input, maxInputBytes: 10 }),
    ).rejects.toMatchObject({ kind: "invalid_response" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
