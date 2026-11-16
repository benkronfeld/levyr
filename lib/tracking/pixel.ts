/**
 * Pure open-pixel heuristics. Client-safe on purpose: no `server-only`, no
 * Node built-ins, no environment access. The route supplies headers, cookies,
 * and the message's `sent_at`; these helpers only decide.
 */

/** A pixel fetched this soon after a send is almost certainly a proxy. */
const PROXY_FETCH_WINDOW_MS = 15_000;

/**
 * User-agent fragments for the image proxies and security scanners that load
 * mail images on the recipient's behalf. Matching is case-insensitive.
 */
const PROXY_USER_AGENTS = [
  "googleimageproxy",
  "googlebot-image",
  "apple mail privacy",
  "apple-mail-privacy",
  "mail privacy protection",
  "apple privacy proxy",
  "slurp", // Yahoo! Slurp
  "mimecast",
  "proofpoint",
  "barracuda",
] as const;

/** Purpose headers that mean a machine is warming up or previewing a link. */
const PROXY_PURPOSES = ["prefetch", "preview"] as const;

const SUPABASE_AUTH_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;
const TRACKING_TOKEN = /^[A-Za-z0-9_-]{1,128}$/;
const PNG_SUFFIX = /\.png$/i;

export interface ProxyCheckInput {
  userAgent: string | null | undefined;
  /** The `x-purpose` (preferred) or `purpose` header value, if any. */
  purpose: string | null | undefined;
  /** The message's `sent_at` column: an ISO timestamp or null when unsent. */
  sentAt: string | null | undefined;
  now: Date;
}

/**
 * True when an open looks machine-generated: a known proxy user agent, a
 * prefetch/preview purpose header, or a fetch within 15 seconds of the send.
 * A missing or unparseable `sentAt` simply means the timing signal is ignored.
 */
export function isProbableProxy(input: ProxyCheckInput): boolean {
  const userAgent = (input.userAgent ?? "").toLowerCase();

  if (userAgent !== "") {
    for (const pattern of PROXY_USER_AGENTS) {
      if (userAgent.includes(pattern)) return true;
    }

    // Apple's Mail Privacy Protection proxy is described inconsistently across
    // OS versions; require "apple" plus a privacy/proxy marker rather than one
    // exact product string.
    if (
      userAgent.includes("apple") &&
      (userAgent.includes("privacy") || userAgent.includes("proxy"))
    ) {
      return true;
    }
  }

  const purpose = (input.purpose ?? "").toLowerCase();
  for (const marker of PROXY_PURPOSES) {
    if (purpose.includes(marker)) return true;
  }

  if (typeof input.sentAt === "string" && input.sentAt.trim() !== "") {
    const sentAt = Date.parse(input.sentAt);
    if (Number.isFinite(sentAt)) {
      const delta = Math.abs(input.now.getTime() - sentAt);
      if (delta <= PROXY_FETCH_WINDOW_MS) return true;
    }
  }

  return false;
}

/**
 * True when any request cookie is a Supabase auth session (including each
 * chunked `.0`, `.1`, … part). The owner's own views are not opens.
 */
export function hasOwnerSessionCookie(cookies: { name: string }[]): boolean {
  return cookies.some((cookie) => SUPABASE_AUTH_COOKIE.test(cookie.name));
}

/** Removes a single trailing `.png`; the route accepts both spellings. */
export function stripPngSuffix(token: string): string {
  return token.replace(PNG_SUFFIX, "");
}

/** Tokens are 1–128 URL-safe characters; anything else is malformed. */
export function isValidTrackingToken(token: string): boolean {
  return TRACKING_TOKEN.test(token);
}
