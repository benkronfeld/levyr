import { secretsEqual } from "@/lib/crypto/spike-gate";

/** Extracts the token from an `Authorization: Bearer <token>` header. */
export function bearerToken(headerValue: string | null | undefined): string | null {
  if (typeof headerValue !== "string") return null;

  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  if (!match) return null;

  const token = match[1].trim();
  return token === "" ? null : token;
}

/**
 * Constant-time bearer check used by every cron endpoint. Both sides are
 * SHA-256 hashed before comparison so a length difference cannot leak.
 */
export function isCronAuthorized(
  authorizationHeader: string | null | undefined,
  secret: string,
): boolean {
  const token = bearerToken(authorizationHeader);
  return token !== null && secretsEqual(token, secret);
}
