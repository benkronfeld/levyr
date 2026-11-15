import { describe, expect, it } from "vitest";

import {
  SPIKE_COOKIE,
  SPIKE_COOKIE_MAX_AGE_SECONDS,
  issueGateToken,
  secretsEqual,
  verifyGateToken,
} from "./spike-gate";

const SECRET = "spike-gate-test-secret";
const NOW = Date.UTC(2026, 10, 15, 12, 0, 0);

function replaceSignatureChar(token: string): string {
  const [version, expiresAt, signature] = token.split(":");
  const first = signature[0] === "A" ? "B" : "A";
  return `${version}:${expiresAt}:${first}${signature.slice(1)}`;
}

describe("constants", () => {
  it("exposes the documented cookie name and lifetime", () => {
    expect(SPIKE_COOKIE).toBe("gatherer_spike");
    expect(SPIKE_COOKIE_MAX_AGE_SECONDS).toBe(12 * 60 * 60);
  });
});

describe("issueGateToken / verifyGateToken", () => {
  it("verifies a freshly issued token", () => {
    const token = issueGateToken(SECRET, { now: NOW });

    expect(verifyGateToken(token, SECRET, { now: NOW })).toBe(true);
  });

  it("accepts a token until its expiry second", () => {
    const token = issueGateToken(SECRET, { now: NOW });
    const justBeforeExpiry = NOW + SPIKE_COOKIE_MAX_AGE_SECONDS * 1000 - 1000;

    expect(verifyGateToken(token, SECRET, { now: justBeforeExpiry })).toBe(true);
  });

  it("rejects an expired token, including exactly at expiry", () => {
    const token = issueGateToken(SECRET, { now: NOW, ttlSeconds: 60 });

    expect(verifyGateToken(token, SECRET, { now: NOW + 59_000 })).toBe(true);
    expect(verifyGateToken(token, SECRET, { now: NOW + 60_000 })).toBe(false);
    expect(verifyGateToken(token, SECRET, { now: NOW + 61_000 })).toBe(false);
  });

  it("uses a 12 hour default lifetime", () => {
    const token = issueGateToken(SECRET, { now: NOW });
    const expiresAt = Number(token.split(":")[1]);

    expect(expiresAt).toBe(Math.floor(NOW / 1000) + SPIKE_COOKIE_MAX_AGE_SECONDS);
  });

  it("produces v1 with a base64url HMAC and never the raw secret", () => {
    const token = issueGateToken(SECRET, { now: NOW });
    const parts = token.split(":");

    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe("v1");
    expect(parts[2]).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token).not.toBe(SECRET);
    expect(token).not.toContain(SECRET);
  });

  it("rejects a token signed with the wrong secret", () => {
    const token = issueGateToken(SECRET, { now: NOW });

    expect(verifyGateToken(token, "a-different-secret", { now: NOW })).toBe(false);
  });

  it("rejects a tampered expiry or signature", () => {
    const token = issueGateToken(SECRET, { now: NOW, ttlSeconds: 60 });
    const [version, expiresAt, signature] = token.split(":");

    const movedExpiry = `${version}:${Number(expiresAt) + 1}:${signature}`;
    const badSignature = replaceSignatureChar(token);

    expect(verifyGateToken(movedExpiry, SECRET, { now: NOW })).toBe(false);
    expect(verifyGateToken(badSignature, SECRET, { now: NOW })).toBe(false);
  });

  it("rejects a tampered version", () => {
    const token = issueGateToken(SECRET, { now: NOW });

    expect(verifyGateToken(token.replace(/^v1:/, "v2:"), SECRET, { now: NOW })).toBe(
      false,
    );
  });

  it("returns false without throwing for malformed or missing input", () => {
    const valid = issueGateToken(SECRET, { now: NOW });
    const [version, expiresAt, signature] = valid.split(":");

    const malformed = [
      undefined,
      "",
      "v1",
      "v1:1234567890",
      `${version}:${expiresAt}:${signature}:extra`,
      `v2:${expiresAt}:${signature}`,
      `v1:not-a-number:${signature}`,
      `v1:-1:${signature}`,
      `v1:${expiresAt}:!!!`,
      `v1:${expiresAt}:A`,
      `v1:${expiresAt}:${signature.slice(0, -1)}`,
    ];

    for (const token of malformed) {
      expect(() => verifyGateToken(token, SECRET, { now: NOW })).not.toThrow();
      expect(verifyGateToken(token, SECRET, { now: NOW })).toBe(false);
    }
  });
});

describe("secretsEqual", () => {
  it("compares equal and unequal values", () => {
    expect(secretsEqual(SECRET, SECRET)).toBe(true);
    expect(secretsEqual(SECRET, `${SECRET}-other`)).toBe(false);
    expect(secretsEqual("", "")).toBe(true);
  });

  it("handles unequal lengths without throwing", () => {
    expect(() => secretsEqual("short", "a-much-longer-secret-value")).not.toThrow();
    expect(secretsEqual("short", "a-much-longer-secret-value")).toBe(false);
    expect(secretsEqual("", SECRET)).toBe(false);
  });

  it("handles Unicode safely", () => {
    expect(secretsEqual("pässwörd-🔐", "pässwörd-🔐")).toBe(true);
    expect(secretsEqual("pässwörd-🔐", "pässwörd-🔓")).toBe(false);
    expect(secretsEqual("日本語", "日本語-and-more")).toBe(false);
  });
});
