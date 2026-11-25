import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.unstubAllEnvs();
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
