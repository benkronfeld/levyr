import "server-only";

import { extractSiteName } from "@/lib/companies/site-name";
import { fetchSitePage } from "@/lib/companies/site-page";

/** Keeps the Finder's Add click responsive when a site is slow or dead. */
const FETCH_TIMEOUT_MS = 3_000;

/**
 * The company name a domain's site declares, or null. One bounded fetch of the
 * homepage; never throws, because a company name is enrichment, not a reason to
 * fail the record that asked for it.
 */
export async function fetchCompanyName(
  domain: string | null,
): Promise<string | null> {
  if (domain === null || domain.trim() === "") return null;

  const page = await fetchSitePage(
    `https://${domain.trim()}/`,
    FETCH_TIMEOUT_MS,
  );
  if (page === null) return null;

  try {
    return extractSiteName(page.html, domain);
  } catch {
    // A malformed page is enrichment noise, never a reason to fail the save.
    return null;
  }
}
