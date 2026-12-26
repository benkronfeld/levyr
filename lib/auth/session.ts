/**
 * App-enforced session time-box (Supabase's built-in one is a paid feature).
 *
 * The sign-in time comes from the access token's `amr` claim, which is covered
 * by the token signature and survives refreshes. This only decodes the token:
 * callers must first validate the session with `auth.getUser()`.
 *
 * Kept free of `server-only` and Next imports so `proxy.ts` can import it.
 */

export const MAX_SESSION_SECONDS = 43_200;

/** Earliest `amr[].timestamp` in seconds, or null if it cannot be read. */
function signedInAt(accessToken: string): number | null {
  try {
    const segment = accessToken.split(".")[1];
    if (!segment) return null;

    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
    const payload: unknown = JSON.parse(atob(base64));
    if (typeof payload !== "object" || payload === null) return null;

    const amr = (payload as Record<string, unknown>).amr;
    if (!Array.isArray(amr)) return null;

    const timestamps = amr
      .map((entry: unknown) =>
        typeof entry === "object" && entry !== null
          ? (entry as Record<string, unknown>).timestamp
          : undefined,
      )
      .filter(
        (value): value is number =>
          typeof value === "number" && Number.isFinite(value),
      );

    return timestamps.length > 0 ? Math.min(...timestamps) : null;
  } catch {
    return null;
  }
}

/** Fails closed: a missing or unreadable sign-in time counts as expired. */
export function isSessionExpired(
  accessToken: string | null | undefined,
  nowMs: number,
): boolean {
  if (!accessToken) return true;

  const startedAt = signedInAt(accessToken);
  if (startedAt === null) return true;

  return nowMs / 1000 - startedAt >= MAX_SESSION_SECONDS;
}
