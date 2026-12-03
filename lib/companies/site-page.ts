import "server-only";

import { isSafeLogoSiteUrl } from "./logo";

const DEFAULT_TIMEOUT_MS = 4_000;
const MAX_HTML_BYTES = 256 * 1024;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export interface SitePage {
  html: string;
  /** The final URL after redirects. */
  url: string;
}

/** Reads at most `limit` bytes of a response body as text. */
async function readTextCapped(
  response: Response,
  limit: number,
): Promise<string> {
  if (response.body === null) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;

  try {
    while (bytes < limit) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value === undefined) continue;
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    await reader.cancel().catch(() => {
      // The body is already being discarded; a cancel failure changes nothing.
    });
  }
}

/**
 * Fetches one company website and returns its HTML, or null when the page
 * cannot be read. Never throws: callers treat the page as optional enrichment,
 * and a slow or unavailable site must not fail the work that asked for it.
 *
 * The URL is owner-entered, not user-facing input from strangers, so this is a
 * best-effort fetch rather than a hardened crawler. `isSafeLogoSiteUrl` rejects
 * loopback and internal-looking hosts before the request starts.
 */
export async function fetchSitePage(
  url: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<SitePage | null> {
  if (!isSafeLogoSiteUrl(url)) return null;

  try {
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": USER_AGENT,
      },
    });

    if (!response.ok) return null;
    if (!isSafeLogoSiteUrl(response.url || url)) return null;

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("html")) return null;

    return {
      html: await readTextCapped(response, MAX_HTML_BYTES),
      url: response.url || url,
    };
  } catch {
    return null;
  }
}
