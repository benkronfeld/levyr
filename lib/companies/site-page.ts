import "server-only";

import { readTextCapped, safeFetch } from "./safe-fetch";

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

/**
 * Fetches one company website and returns its HTML, or null when the page
 * cannot be read. Never throws: callers treat the page as optional enrichment,
 * and a slow or unavailable site must not fail the work that asked for it.
 *
 * The address can come from search results or a third-party page, so it goes
 * through `safeFetch`, which refuses internal hosts on every redirect.
 */
export async function fetchSitePage(
  url: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<SitePage | null> {
  try {
    const result = await safeFetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": USER_AGENT,
      },
    });

    if (result === null) return null;
    const { response } = result;
    const contentType = response.headers.get("content-type") ?? "";
    if (!response.ok || !contentType.toLowerCase().includes("html")) {
      await response.body?.cancel();
      return null;
    }

    return {
      html: await readTextCapped(response, MAX_HTML_BYTES),
      url: result.url,
    };
  } catch {
    return null;
  }
}
