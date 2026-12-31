import { createHmac, randomBytes } from "node:crypto";

/**
 * Opaque credentials: 256 random bits, stored only as an HMAC under
 * `mcpConfig().signingKey`.
 */
export function randomToken(prefix = ""): string {
  return `${prefix}${randomBytes(32).toString("base64url")}`;
}

/** The stored form of a code, access token or refresh token. */
export function hashToken(token: string, key: string): string {
  return createHmac("sha256", key).update(token).digest("hex");
}
