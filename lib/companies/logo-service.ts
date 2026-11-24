import "server-only";

import {
  extractCompanyLogoUrl,
  isSafeLogoSiteUrl,
} from "@/lib/companies/logo";

const FETCH_TIMEOUT_MS = 4_000;
const MAX_HTML_BYTES = 256 * 1024;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0 Safari/537.36";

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
 * Fetches the company's website and returns the best icon URL it declares, or
 * null when the page cannot be read. Never throws: a logo is optional, and a
 * save must not fail because a website is slow, unavailable, or has no icon.
 *
 * The URL is owner-entered, not user-facing input from strangers, so this is a
 * best-effort fetch rather than a hardened crawler. `isSafeLogoSiteUrl` rejects
 * loopback and internal-looking hosts before the request starts.
 */
export async function fetchCompanyLogoUrl(
  website: string | null,
): Promise<string | null> {
  if (website === null || !isSafeLogoSiteUrl(website)) return null;

  try {
    const response = await fetch(website, {
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": USER_AGENT,
      },
    });

    if (!response.ok) return null;
    if (!isSafeLogoSiteUrl(response.url || website)) return null;

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("html")) return null;

    const html = await readTextCapped(response, MAX_HTML_BYTES);
    return extractCompanyLogoUrl(html, response.url || website);
  } catch {
    return null;
  }
}
