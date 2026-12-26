import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/api-usage", () => ({ insertApiUsage: vi.fn() }));

import { insertApiUsage } from "@/lib/supabase/api-usage";

import { withUsageFeature } from "./context";
import { recordUsage } from "./record";

const insert = vi.mocked(insertApiUsage);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  insert.mockReset();
  insert.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("recordUsage", () => {
  it("builds the record with the current feature and list price", async () => {
    await withUsageFeature("autofill", () =>
      recordUsage({
        provider: "tavily",
        outcome: "ok",
        credits: 2,
        searchDepth: "advanced",
      }),
    );

    expect(insert).toHaveBeenCalledWith(
      {
        provider: "tavily",
        feature: "autofill",
        outcome: "ok",
        model: null,
        inputTokens: 0,
        cachedInputTokens: 0,
        outputTokens: 0,
        credits: 2,
        searchDepth: "advanced",
        costUsd: 0.016,
      },
      { signal: expect.any(AbortSignal) },
    );
  });

  it("clamps counts and drops a model id the table would reject", async () => {
    await recordUsage({
      provider: "deepseek",
      outcome: "error",
      model: "not a model id",
      inputTokens: -5,
      cachedInputTokens: Number.NaN,
      outputTokens: 10.4,
    });

    expect(insert.mock.calls[0]?.[0]).toMatchObject({
      feature: "unattributed",
      model: null,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 10,
      credits: 0,
    });
  });

  it("swallows insert failures and logs only provider and feature", async () => {
    insert.mockRejectedValue(new Error("secret detail"));

    await expect(
      recordUsage({ provider: "generect", outcome: "ok" }),
    ).resolves.toBeUndefined();

    expect(console.error).toHaveBeenCalledWith("Failed to record API usage", {
      provider: "generect",
      feature: "unattributed",
    });
  });

  it("gives up after 2 seconds and aborts the insert", async () => {
    insert.mockReturnValue(new Promise<void>(() => {}));
    let done = false;
    const pending = recordUsage({ provider: "hunter", outcome: "ok" }).then(
      () => {
        done = true;
      },
    );

    await vi.advanceTimersByTimeAsync(1_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;

    expect(done).toBe(true);
    expect(insert.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });
});
