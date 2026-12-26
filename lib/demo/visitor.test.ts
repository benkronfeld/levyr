import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { visitorHash } from "./visitor";

vi.mock("server-only", () => ({}));

const from = (address: string) =>
  visitorHash(new Headers({ "x-real-ip": address }));

describe("visitorHash", () => {
  beforeEach(() => vi.stubEnv("DEMO_COOKIE_SECRET", "s".repeat(32)));
  afterEach(() => vi.unstubAllEnvs());

  it("is stable per address and never contains it", () => {
    expect(from("203.0.113.7")).toBe(from("203.0.113.7"));
    expect(from("203.0.113.7")).toMatch(/^[0-9a-f]{64}$/);
    expect(from("203.0.113.8")).not.toBe(from("203.0.113.7"));
  });

  it("treats one IPv6 network as one visitor", () => {
    expect(from("2001:db8:1:2:aaaa::1")).toBe(from("2001:0db8:1:2::9"));
    expect(from("2001:db8:1:3::1")).not.toBe(from("2001:db8:1:2::1"));
  });

  it("falls back to the forwarded address", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" });
    expect(visitorHash(headers)).toBe(from("203.0.113.7"));
  });

  it("refuses a short secret", () => {
    vi.stubEnv("DEMO_COOKIE_SECRET", "short");
    expect(() => from("203.0.113.7")).toThrow();
  });
});
