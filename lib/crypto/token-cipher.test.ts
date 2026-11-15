import { describe, expect, it } from "vitest";

import {
  TokenCipherError,
  decryptToken,
  encryptToken,
  parseEncryptionKey,
} from "./token-cipher";

const KEY = Buffer.from("0123456789abcdef0123456789abcdef", "utf8");
const OTHER_KEY = Buffer.from("fedcba9876543210fedcba9876543210", "utf8");

function flipByte(part: string, index: number): string {
  const bytes = Buffer.from(part, "base64url");
  bytes[index % bytes.length] ^= 0xff;
  return bytes.toString("base64url");
}

function captureError(fn: () => unknown): Error {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error("Expected function to throw");
}

describe("parseEncryptionKey", () => {
  it("accepts exactly 32 bytes encoded as 64 hex characters", () => {
    expect(parseEncryptionKey(KEY.toString("hex"))).toEqual(KEY);
    expect(parseEncryptionKey(KEY.toString("hex").toUpperCase())).toEqual(KEY);
    expect(parseEncryptionKey(`  ${KEY.toString("hex")}  `)).toEqual(KEY);
  });

  it("accepts standard base64 and base64url", () => {
    expect(parseEncryptionKey(KEY.toString("base64"))).toEqual(KEY);
    expect(parseEncryptionKey(KEY.toString("base64url"))).toEqual(KEY);
    expect(parseEncryptionKey(`\n${KEY.toString("base64url")}\t`)).toEqual(KEY);
  });

  it("rejects decoded keys that are 31 or 33 bytes", () => {
    expect(() => parseEncryptionKey(Buffer.alloc(31, 7).toString("base64"))).toThrow(
      TokenCipherError,
    );
    expect(() => parseEncryptionKey(Buffer.alloc(33, 7).toString("base64"))).toThrow(
      TokenCipherError,
    );
  });

  it("rejects passphrases, empty values, and malformed base64", () => {
    for (const value of [
      "",
      "   ",
      "hunter2",
      "correct horse battery staple",
      "not_base64!",
      "A", // base64url length 1 is impossible
    ]) {
      expect(() => parseEncryptionKey(value)).toThrow(TokenCipherError);
    }
  });

  it("does not leak key material in the error message", () => {
    const raw = "correct horse battery staple";
    const error = captureError(() => parseEncryptionKey(raw));

    expect(error).toBeInstanceOf(TokenCipherError);
    expect(error.message).not.toContain(raw);
  });
});

describe("encryptToken / decryptToken", () => {
  it("round-trips ASCII and Unicode plaintext", () => {
    for (const plaintext of [
      "1//04abcDEF-refresh_token.value",
      "tökén-日本語-🔐-Ω",
      "",
    ]) {
      expect(decryptToken(encryptToken(plaintext, KEY), KEY)).toBe(plaintext);
    }
  });

  it("produces a four-part v1 envelope with base64url parts", () => {
    const envelope = encryptToken("refresh-token", KEY);
    const parts = envelope.split(":");

    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe("v1");
    for (const part of parts.slice(1)) {
      expect(part).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it("never embeds the plaintext in the envelope", () => {
    const plaintext = "super-secret-refresh-token-value";
    expect(encryptToken(plaintext, KEY)).not.toContain(plaintext);
  });

  it("uses a fresh IV per encryption", () => {
    const first = encryptToken("refresh-token", KEY);
    const second = encryptToken("refresh-token", KEY);

    expect(first).not.toBe(second);
    expect(decryptToken(first, KEY)).toBe("refresh-token");
    expect(decryptToken(second, KEY)).toBe("refresh-token");
  });

  it("rejects a token encrypted under a different key", () => {
    const envelope = encryptToken("refresh-token", KEY);
    const error = captureError(() => decryptToken(envelope, OTHER_KEY));

    expect(error).toBeInstanceOf(TokenCipherError);
    expect(error.message).not.toContain("refresh-token");
  });

  it("rejects tampering with the version, IV, tag, or ciphertext", () => {
    const plaintext = "refresh-token";
    const [version, iv, tag, ciphertext] = encryptToken(plaintext, KEY).split(":");

    const tampered = [
      ["v2", iv, tag, ciphertext].join(":"),
      [version, flipByte(iv, 0), tag, ciphertext].join(":"),
      [version, iv, flipByte(tag, 0), ciphertext].join(":"),
      [version, iv, tag, flipByte(ciphertext, 0)].join(":"),
    ];

    for (const envelope of tampered) {
      expect(() => decryptToken(envelope, KEY)).toThrow(TokenCipherError);
    }
  });

  it("rejects malformed envelopes", () => {
    const envelope = encryptToken("refresh-token", KEY);
    const parts = envelope.split(":");
    const malformed = [
      "",
      "v1",
      "v1:only-two",
      "v1:only-three",
      `${envelope}:extra`,
      parts.join(":").replace("v1:", "v0:"),
      [parts[0], "!!!!", parts[2], parts[3]].join(":"),
      [parts[0], parts[1], "!!!!", parts[3]].join(":"),
      [parts[0], parts[1], parts[2], "!!!!"].join(":"),
    ];

    for (const candidate of malformed) {
      expect(() => decryptToken(candidate, KEY)).toThrow(TokenCipherError);
    }
  });

  it("rejects encryptions and decryptions with a wrong-sized key", () => {
    expect(() => encryptToken("refresh-token", Buffer.alloc(31))).toThrow(
      TokenCipherError,
    );
    expect(() =>
      decryptToken(encryptToken("refresh-token", KEY), Buffer.alloc(33)),
    ).toThrow(TokenCipherError);
  });
});
