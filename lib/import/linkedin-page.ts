import "server-only";

import { ProviderError } from "@/lib/providers/http";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import type { TavilyResult } from "@/lib/providers/tavily-format";

import { findExactLinkedInResult } from "./profile";

/**
 * Ten results, not five: the exact page usually ranks first but can sit a few
 * places down, and only the exact page is ever used.
 */
export const LINKEDIN_PROFILE_RESULTS = 10;

/**
 * The exact LinkedIn profile page for a slug: one Tavily search restricted to
 * linkedin.com, accepting only the result whose URL is `/in/<slug>`. Returns
 * null when the page is not in the results; a namesake is never returned.
 * The LinkedIn page itself is never fetched.
 */
export async function searchLinkedInProfilePage(
  slug: string,
): Promise<TavilyResult | null> {
  if (!isTavilyConfigured()) {
    throw new ProviderError("tavily", "auth", "Tavily is not configured");
  }

  const { results } = await searchTavily({
    query: slug,
    includeDomains: ["linkedin.com"],
    maxResults: LINKEDIN_PROFILE_RESULTS,
  });

  return findExactLinkedInResult(results, "profile", slug);
}
