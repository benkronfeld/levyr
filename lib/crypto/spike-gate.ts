import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SPIKE_COOKIE = "gatherer_spike";
export const SPIKE_COOKIE_MAX_AGE_SECONDS = 12 * 60 * 60;

const TOKEN_VERSION = "v1";
const HMAC_DOMAIN = "gatherer-spike-gate-v1";
const HMAC_BYTES = 32;

function signExpiry(secret: string, expiresAtEpochSeconds: string): Buffer {
  return createHmac("sha256", secret)
    .update(`${HMAC_DOMAIN}:${expiresAtEpochSeconds}`, "utf8")
    .digest();
}

/**
 * Issues `v1:<expiresAtEpochSeconds>:<hmacBase64url>`. The HMAC covers the
 * expiry and a domain prefix so the value can never be the raw secret.
 */
export function issueGateToken(
  secret: string,
  options: { ttlSeconds?: number; now?: number } = {},
): string {
  const now = options.now ?? Date.now();
  const ttlSeconds = options.ttlSeconds ?? SPIKE_COOKIE_MAX_AGE_SECONDS;
  const expiresAt = Math.floor(now / 1000) + ttlSeconds;
  const expiresAtText = String(expiresAt);

  const signature = signExpiry(secret, expiresAtText).toString("base64url");

  return `${TOKEN_VERSION}:${expiresAtText}:${signature}`;
}

/**
 * Returns false for any malformed, expired, or incorrectly signed token.
 * Never throws, and never leaks whether the failure was structural.
 */
export function verifyGateToken(
  token: string | undefined,
  secret: string,
  options: { now?: number } = {},
): boolean {
  if (typeof token !== "string" || token.length === 0) {
    return false;
  }

  const parts = token.split(":");
  if (parts.length !== 3) {
    return false;
  }

  const [version, expiresAtText, signatureText] = parts;
  if (version !== TOKEN_VERSION) {
    return false;
  }

  if (!/^\d{1,16}$/.test(expiresAtText)) {
    return false;
  }

  const expiresAt = Number(expiresAtText);
  if (!Number.isSafeInteger(expiresAt)) {
    return false;
  }

  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
  if (expiresAt <= nowSeconds) {
    return false;
  }

  if (!/^[A-Za-z0-9_-]+$/.test(signatureText) || signatureText.length % 4 === 1) {
    return false;
  }

  const provided = Buffer.from(signatureText, "base64url");
  if (provided.length !== HMAC_BYTES) {
    return false;
  }

  const expected = signExpiry(secret, expiresAtText);
  return timingSafeEqual(provided, expected);
}

/**
 * Constant-time string comparison. Both inputs are hashed first so unequal
 * lengths can never make timingSafeEqual throw.
 */
export function secretsEqual(a: string, b: string): boolean {
  const digestA = createHash("sha256").update(a, "utf8").digest();
  const digestB = createHash("sha256").update(b, "utf8").digest();

  return timingSafeEqual(digestA, digestB);
}
