import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { assertDemoEnv, FORBIDDEN_DEMO_ENV } from "./mode";

describe("assertDemoEnv", () => {
  beforeEach(() => {
    for (const name of FORBIDDEN_DEMO_ENV) vi.stubEnv(name, "");
    vi.stubEnv("DEMO_MODE", "1");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("passes when no production variable is set", () => {
    expect(() => assertDemoEnv()).not.toThrow();
  });

  it("treats a blank value as unset", () => {
    vi.stubEnv("CRON_SECRET", "   ");
    expect(() => assertDemoEnv()).not.toThrow();
  });

  it.each(FORBIDDEN_DEMO_ENV)("refuses %s without printing it", (name) => {
    vi.stubEnv(name, "value-to-keep-private");
    expect(() => assertDemoEnv()).toThrow(name);
    expect(() => assertDemoEnv()).not.toThrow("value-to-keep-private");
  });

  it("does nothing outside demo mode", () => {
    vi.stubEnv("DEMO_MODE", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key");
    expect(() => assertDemoEnv()).not.toThrow();
  });
});
