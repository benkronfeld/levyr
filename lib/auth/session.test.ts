import { describe, expect, it } from "vitest";

import { isSessionExpired, MAX_SESSION_SECONDS } from "./session";

const NOW_MS = 1_800_000_000_000;
const NOW_S = NOW_MS / 1000;

function token(payload: unknown): string {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "HS256" })}.${encode(payload)}.signature`;
}

function signedInSecondsAgo(seconds: number): string {
  return token({ amr: [{ method: "password", timestamp: NOW_S - seconds }] });
}

describe("isSessionExpired", () => {
  it("accepts a fresh session", () => {
    expect(isSessionExpired(signedInSecondsAgo(60), NOW_MS)).toBe(false);
    expect(
      isSessionExpired(signedInSecondsAgo(MAX_SESSION_SECONDS - 1), NOW_MS),
    ).toBe(false);
  });

  it("expires at exactly 12 hours", () => {
    expect(
      isSessionExpired(signedInSecondsAgo(MAX_SESSION_SECONDS), NOW_MS),
    ).toBe(true);
  });

  it("expires an older session", () => {
    expect(
      isSessionExpired(signedInSecondsAgo(MAX_SESSION_SECONDS * 3), NOW_MS),
    ).toBe(true);
  });

  it("uses the earliest amr timestamp", () => {
    const accessToken = token({
      amr: [
        { method: "token_refresh", timestamp: NOW_S - 60 },
        { method: "password", timestamp: NOW_S - MAX_SESSION_SECONDS },
      ],
    });
    expect(isSessionExpired(accessToken, NOW_MS)).toBe(true);
  });

  it("treats a missing or unusable amr claim as expired", () => {
    expect(isSessionExpired(token({ sub: "user" }), NOW_MS)).toBe(true);
    expect(isSessionExpired(token({ amr: [] }), NOW_MS)).toBe(true);
    expect(isSessionExpired(token({ amr: ["password"] }), NOW_MS)).toBe(true);
  });

  it("treats a missing or garbage token as expired", () => {
    expect(isSessionExpired(undefined, NOW_MS)).toBe(true);
    expect(isSessionExpired("", NOW_MS)).toBe(true);
    expect(isSessionExpired("not-a-token", NOW_MS)).toBe(true);
    expect(isSessionExpired("a.%%%.c", NOW_MS)).toBe(true);
  });
});
