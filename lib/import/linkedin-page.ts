import "server-only";

import { ProviderError } from "@/lib/providers/http";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import type { TavilyResult } from "@/lib/providers/tavily-format";

import { findExactLinkedInResult } from "./profile";
import { selectLinkedInProfileUrl } from "./profile-search";

/**
 * Ten results, not five: the exact page usually ranks first but can sit a few
 * places down, and only the exact page is ever used.
 */
export const LINKEDIN_PROFILE_RESULTS = 10;

/** A broad search for a person whose profile URL is not yet known. */
const LINKEDIN_SEARCH_RESULTS = 10;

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

/**
 * Discovers a person's LinkedIn profile when no exact URL is known. A
 * LinkedIn-only search returns posts far more often than profiles, so this is
 * a general search for the name, employer, and "linkedin profile"; only a
 * `/in/<slug>` result that names the person together with a known employer is
 * accepted. Returns null when the results do not support that identification;
 * a namesake is never returned.
 */
export async function findLinkedInProfileUrl(input: {
  fullName: string;
  company: string | null;
  domain: string;
}): Promise<string | null> {
  if (!isTavilyConfigured()) return null;

  const context = input.company?.trim() || input.domain;

  try {
    const { results } = await searchTavily({
      query: `"${input.fullName}" ${context} linkedin profile`,
      maxResults: LINKEDIN_SEARCH_RESULTS,
    });

    return selectLinkedInProfileUrl(results, {
      fullName: input.fullName,
      companies: [input.company],
    });
  } catch (error) {
    console.error(
      "LinkedIn profile discovery failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return null;
  }
}
