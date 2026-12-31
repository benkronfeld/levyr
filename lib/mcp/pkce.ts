import { createHash, timingSafeEqual } from "node:crypto";

/** PKCE (RFC 7636), S256 only. */

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;

export function isValidChallenge(challenge: string): boolean {
  return CHALLENGE.test(challenge);
}

export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!VERIFIER.test(verifier) || !CHALLENGE.test(challenge)) return false;
  const computed = createHash("sha256").update(verifier).digest("base64url");
  return timingSafeEqual(Buffer.from(computed), Buffer.from(challenge));
}
