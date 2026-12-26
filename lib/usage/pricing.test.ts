import { describe, expect, it } from "vitest";

import { isDeepseekPeak, usageCostUsd } from "./pricing";
import type { UsageEntry } from "./types";

// 2026-12-23 is a Wednesday; 2026-12-26 is a Saturday.
const OFF_PEAK = new Date("2026-12-23T12:00:00Z");
const PEAK = new Date("2026-12-23T02:00:00Z");

function deepseek(model: string | null): UsageEntry {
  return {
    provider: "deepseek",
    outcome: "ok",
    model,
    inputTokens: 2_000_000,
    cachedInputTokens: 1_000_000,
    outputTokens: 1_000_000,
  };
}

describe("isDeepseekPeak", () => {
  it.each([
    ["00:59:59", false],
    ["01:00:00", true],
    ["03:59:59", true],
    ["04:00:00", false],
    ["05:59:59", false],
    ["06:00:00", true],
    ["09:59:59", true],
    ["10:00:00", false],
  ])("%s UTC on a weekday", (time, expected) => {
    expect(isDeepseekPeak(new Date(`2026-12-23T${time}Z`))).toBe(expected);
  });

  it("is never peak on weekends", () => {
    expect(isDeepseekPeak(new Date("2026-12-26T02:00:00Z"))).toBe(false);
    expect(isDeepseekPeak(new Date("2026-12-27T07:00:00Z"))).toBe(false);
  });
});

describe("usageCostUsd", () => {
  it("prices flash, including legacy names", () => {
    expect(usageCostUsd(deepseek("deepseek-flash"), OFF_PEAK)).toBe(0.753);
    expect(usageCostUsd(deepseek("deepseek-v4-flash-0901"), OFF_PEAK)).toBe(
      0.753,
    );
  });

  it("prices pro, and unknown models as pro", () => {
    expect(usageCostUsd(deepseek("deepseek-v4-pro"), OFF_PEAK)).toBe(2.662);
    expect(usageCostUsd(deepseek("something-new"), OFF_PEAK)).toBe(2.662);
    expect(usageCostUsd(deepseek(null), OFF_PEAK)).toBe(2.662);
  });

  it("doubles DeepSeek at peak", () => {
    expect(usageCostUsd(deepseek("deepseek-flash"), PEAK)).toBe(1.506);
  });

  it("bills failed DeepSeek calls that report tokens", () => {
    const entry: UsageEntry = {
      ...deepseek("deepseek-flash"),
      outcome: "error",
    };
    expect(usageCostUsd(entry, OFF_PEAK)).toBe(0.753);
  });

  it("never counts more cached tokens than input tokens", () => {
    const entry: UsageEntry = {
      provider: "deepseek",
      outcome: "ok",
      model: "deepseek-flash",
      inputTokens: 1_000_000,
      cachedInputTokens: 5_000_000,
    };
    expect(usageCostUsd(entry, OFF_PEAK)).toBe(0.003);
  });

  it("prices Tavily per credit, at any hour", () => {
    expect(
      usageCostUsd({ provider: "tavily", outcome: "ok", credits: 2 }, PEAK),
    ).toBe(0.016);
  });

  it("charges Generect only when an email was returned", () => {
    const cost = (outcome: UsageEntry["outcome"]) =>
      usageCostUsd({ provider: "generect", outcome }, OFF_PEAK);
    expect(cost("ok")).toBe(0.02);
    expect(cost("not_found")).toBe(0);
    expect(cost("error")).toBe(0);
  });

  it("prices Hunter at zero", () => {
    expect(
      usageCostUsd({ provider: "hunter", outcome: "ok", credits: 1 }, OFF_PEAK),
    ).toBe(0);
  });
});
