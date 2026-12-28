import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, generate } = vi.hoisted(() => ({
  rpc: vi.fn(),
  generate: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/demo/mode", () => ({ isDemo: () => true }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/lib/ai/deepseek", () => ({
  generateWithTools: generate,
  isDeepseekConfigured: () => true,
}));

import { DemoStoreError, globalCapUsd, reserveBudget } from "./budget";
import { answerDemoChat, RESERVE_USD } from "./chat-service";
import { buildChatSnapshot } from "./chat-source";
import { seedDemoState } from "./fixtures";
import { recordUsage } from "@/lib/usage/record";

const question = () => ({
  inviteId: "invite",
  messages: [{ role: "user" as const, content: "Who?" }],
  snapshot: buildChatSnapshot(seedDemoState(new Date())),
});

const held = { data: { status: "ok", charge_id: "c1" }, error: null };

beforeEach(() => {
  vi.stubEnv("DEMO_SUPABASE_URL", "https://demo.example.com");
  vi.stubEnv("DEMO_SUPABASE_SERVICE_ROLE_KEY", "key");
  vi.stubEnv("DEEPSEEK_MODEL", "deepseek-flash");
  rpc.mockReset();
  generate.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("demo budget", () => {
  it("holds against the global cap, 20 by default", async () => {
    rpc.mockResolvedValue(held);
    await reserveBudget("invite", 0.5);
    expect(rpc).toHaveBeenCalledWith("demo_reserve", {
      p_invite: "invite",
      p_amount: 0.5,
      p_global_cap: 20,
    });
    vi.stubEnv("DEMO_GLOBAL_CAP_USD", "nonsense");
    expect(globalCapUsd()).toBe(0);
  });

  it("holds the peak-price ceiling of a question", () => {
    expect(RESERVE_USD).toBeCloseTo(0.18624, 8);
  });

  it("makes no model call when the store fails", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    await expect(answerDemoChat(question())).rejects.toThrow(DemoStoreError);
    expect(generate).not.toHaveBeenCalled();
  });

  it.each([
    ["exhausted", "demo_credit_exhausted"],
    ["invalid", "demo_access_blocked"],
  ])("makes no model call when the invite is %s", async (status, code) => {
    rpc.mockResolvedValue({ data: { status }, error: null });
    await expect(answerDemoChat(question())).rejects.toMatchObject({ code });
    expect(generate).not.toHaveBeenCalled();
  });

  const step = {
    provider: "deepseek" as const,
    outcome: "ok" as const,
    model: "deepseek-flash",
    inputTokens: 1_000_000,
    outputTokens: 1_000_000,
  };

  it("settles what the model and the searches really cost", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
    rpc.mockResolvedValue(held);
    generate.mockImplementation(async () => {
      await recordUsage(step);
      await recordUsage(step);
      await recordUsage({
        provider: "tavily",
        outcome: "ok",
        credits: 1,
        searchDepth: "basic",
      });
      return "Answer.";
    });

    await expect(answerDemoChat(question())).resolves.toEqual({
      answer: "Answer.",
      actions: [],
    });
    expect(rpc).toHaveBeenLastCalledWith("demo_settle_usage", {
      p_charge: "c1",
      p_rows: [
        expect.objectContaining({
          provider: "deepseek",
          calls: 2,
          input_tokens: 2_000_000,
          cost_usd: 1.5,
        }),
        expect.objectContaining({
          provider: "tavily",
          basic_searches: 1,
          cost_usd: 0.008,
        }),
      ],
    });
    vi.useRealTimers();
  });

  it("charges nothing when the call fails before any request", async () => {
    rpc.mockResolvedValue(held);
    generate.mockRejectedValue(new Error("boom"));
    await expect(answerDemoChat(question())).rejects.toThrow("boom");
    expect(rpc).toHaveBeenLastCalledWith("demo_settle_usage", {
      p_charge: "c1",
      p_rows: [],
    });
  });

  it("charges an estimate for a request it stopped waiting for", async () => {
    rpc.mockResolvedValue(held);
    generate.mockImplementation(async () => {
      await recordUsage({
        provider: "deepseek",
        outcome: "error",
        interrupted: true,
      });
      throw new Error("timeout");
    });
    await expect(answerDemoChat(question())).rejects.toThrow("timeout");
    expect(rpc).toHaveBeenLastCalledWith("demo_settle_usage", {
      p_charge: "c1",
      p_rows: [expect.objectContaining({ calls: 1, cost_usd: 0.02304 })],
    });
  });
});
