/**
 * Pure send-retry policy. Client-safe: no server-only imports.
 *
 * Retries are only ever scheduled for failures that prove the message was not
 * accepted. Anything uncertain (network/timeout, 5xx, 408) goes through the
 * RFC 822 reconciliation path instead of a blind resend (never double-send).
 */

import { GmailApiError, isInvalidGrant } from "@/lib/gmail/errors";

/** A message is attempted at most this many times, claim included. */
export const MAX_ATTEMPTS = 3;

/**
 * Delay before the next attempt, or null when attempts are exhausted.
 *
 * `attempts` is the value AFTER the claim incremented it, so attempt 1 failing
 * waits 60s, attempt 2 failing waits 5 minutes, and attempt 3 is final.
 * Values below 1 are treated as the first attempt.
 */
export function retryDelaySeconds(attempts: number): number | null {
  if (attempts <= 1) return 60;
  if (attempts === 2) return 300;
  return null;
}

export type SendErrorKind = "auth" | "retryable" | "permanent" | "ambiguous";

const RATE_LIMIT_REASON = /rate.?limit|quota|limitExceeded|daily.?limit/i;

/**
 * Classifies a send failure:
 * - `auth`: the token/scope is invalid (401, 403 permission) — pause the mailbox.
 * - `retryable`: 429 (nothing accepted) or a 403 rate limit — safe to retry.
 * - `permanent`: a recipient-level 4xx rejection — fail and bounce.
 * - `ambiguous`: network/timeout (status 0), 408, 5xx, or anything unexpected —
 *   the message may have been accepted; reconcile by RFC 822 Message-ID.
 *
 * A plain network failure must never be treated as retryable: Gmail may have
 * accepted the message before the response was lost.
 */
export function classifySendError(error: unknown): SendErrorKind {
  if (isInvalidGrant(error)) return "auth";

  if (error instanceof GmailApiError) {
    if (error.authError) return "auth";

    // No HTTP status: network error or timeout. The request may have landed.
    if (error.status === 0 || error.status === 408) return "ambiguous";

    // 429 proves nothing was accepted.
    if (error.status === 429) return "retryable";

    // A 5xx may follow a partial accept, so it is reconciled, not resent.
    if (error.status >= 500) return "ambiguous";

    // 403 rate limiting is transient; permission/scope problems need a reconnect.
    if (error.status === 403) {
      return error.reason !== null && RATE_LIMIT_REASON.test(error.reason)
        ? "retryable"
        : "auth";
    }

    if (error.status === 401) return "auth";
    if (error.status >= 400) return "permanent";
    return "ambiguous";
  }

  return "ambiguous";
}
