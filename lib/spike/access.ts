import "server-only";

import { getEncryptionKey } from "@/lib/crypto/server-key";
import { decryptToken, TokenCipherError } from "@/lib/crypto/token-cipher";
import { env } from "@/lib/env";
import { isInvalidGrant } from "@/lib/gmail/errors";
import { refreshAccessToken } from "@/lib/gmail/oauth";
import type { Mailbox } from "@/lib/gmail/types";
import { recordMailboxPaused } from "@/lib/health/failures";
import { getMailbox, setMailboxStatus } from "@/lib/supabase/mailboxes";

/**
 * Access-token cache and refresh helper for the spike tools.
 *
 * Tokens are cached per mailbox for 60 seconds, or until 60 seconds before
 * expiry, whichever comes first. A refresh failure that indicates the refresh
 * token is dead pauses the mailbox so the UI stops offering it.
 */

const CACHE_TTL_MS = 60_000;
const EXPIRY_MARGIN_MS = 60_000;

interface CacheEntry {
  accessToken: string;
  expiresAt: number | null;
  fetchedAt: number;
}

const cache = new Map<string, CacheEntry>();

function isFresh(entry: CacheEntry, now: number): boolean {
  if (now - entry.fetchedAt >= CACHE_TTL_MS) return false;
  if (entry.expiresAt === null) return true;
  return entry.expiresAt - now > EXPIRY_MARGIN_MS;
}

/** Pauses the mailbox, swallowing a secondary database failure. */
async function pauseMailbox(id: string): Promise<void> {
  try {
    await setMailboxStatus(id, "paused");
  } catch {
    // Best effort: the original auth error is the one worth surfacing.
  }
  await recordMailboxPaused(id);
}

async function refreshMailbox(mailbox: Mailbox): Promise<CacheEntry> {
  let refreshToken: string;
  try {
    const key = await getEncryptionKey();
    refreshToken = await decryptToken(mailbox.refresh_token_enc, key);
  } catch (error) {
    if (error instanceof TokenCipherError) {
      await pauseMailbox(mailbox.id);
    }
    throw error;
  }

  try {
    const refreshed = await refreshAccessToken({
      refreshToken,
      clientId: env.googleClientId(),
      clientSecret: env.googleClientSecret(),
    });

    const entry: CacheEntry = {
      accessToken: refreshed.accessToken,
      expiresAt: refreshed.expiresAt ?? null,
      fetchedAt: Date.now(),
    };
    cache.set(mailbox.id, entry);
    return entry;
  } catch (error) {
    if (isInvalidGrant(error)) {
      await pauseMailbox(mailbox.id);
    }
    throw error;
  }
}

export async function getMailboxAccess(
  mailboxId: string,
): Promise<{ mailbox: Mailbox; accessToken: string }> {
  const mailbox = await getMailbox(mailboxId);
  if (!mailbox) throw new Error("mailbox_not_found");

  const now = Date.now();
  const cached = cache.get(mailboxId);
  if (cached && isFresh(cached, now)) {
    return { mailbox, accessToken: cached.accessToken };
  }

  const entry = await refreshMailbox(mailbox);
  return { mailbox, accessToken: entry.accessToken };
}

/** Always refreshes, bypassing the cache, and reports the new expiry. */
export async function forceMailboxRefresh(
  mailboxId: string,
): Promise<{ mailbox: Mailbox; expiresAt: number | null }> {
  const mailbox = await getMailbox(mailboxId);
  if (!mailbox) throw new Error("mailbox_not_found");

  const entry = await refreshMailbox(mailbox);
  return { mailbox, expiresAt: entry.expiresAt };
}
