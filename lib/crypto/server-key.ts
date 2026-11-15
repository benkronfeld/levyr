import "server-only";

import { env } from "@/lib/env";
import { parseEncryptionKey } from "@/lib/crypto/token-cipher";

let cachedKey: Buffer | undefined;

/**
 * Returns the process-wide refresh-token encryption key. Parsing is lazy and
 * memoized only after success, so a missing or malformed key fails at first
 * use rather than at module load (`next build` stays secret-free).
 */
export function getEncryptionKey(): Buffer {
  if (cachedKey === undefined) {
    cachedKey = parseEncryptionKey(env.tokenEncryptionKey());
  }

  return cachedKey;
}
