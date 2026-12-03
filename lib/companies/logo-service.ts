import "server-only";

import {
  extractCompanyLogoUrl,
  isSafeLogoSiteUrl,
} from "@/lib/companies/logo";
import { fetchSitePage } from "@/lib/companies/site-page";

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

  const page = await fetchSitePage(website);
  if (page === null) return null;

  return extractCompanyLogoUrl(page.html, page.url);
}
