import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isLocalDemoStore,
  localReserve,
  localTakeSearch,
  LOCAL_CREDIT_USD,
} from "./local-store";

afterEach(() => vi.unstubAllEnvs());

describe("local demo store", () => {
  it("is used only in development with no demo database", () => {
    vi.stubEnv("DEMO_SUPABASE_URL", "");
    vi.stubEnv("DEMO_SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(isLocalDemoStore()).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    expect(isLocalDemoStore()).toBe(true);
    vi.stubEnv("DEMO_SUPABASE_URL", "https://example.supabase.co");
    expect(isLocalDemoStore()).toBe(false);
  });

  it("still enforces the limits", () => {
    expect(localReserve(LOCAL_CREDIT_USD + 1).status).toBe("exhausted");
    expect(localTakeSearch("visitor", 1)).toBe("ok");
    expect(localTakeSearch("visitor", 1)).toBe("exhausted");
  });
});
