/**
 * Pure selection of a person's LinkedIn profile from a LinkedIn-only search.
 * Client-safe: no network access.
 *
 * A profile is accepted only when one result both points at a `/in/<slug>`
 * page and names the person together with a known employer. Common names
 * (Sway, Blue, Tiger) are shared by many people, so a name alone is never
 * enough to choose a profile.
 */

import type { TavilyResult } from "@/lib/providers/tavily-format";

import { normalizeForMatch } from "./extract";
import { parseLinkedInUrl } from "./linkedin";

export interface ProfileSelectionEvidence {
  fullName: string;
  /** Known employers; at least one is required to disambiguate the person. */
  companies: readonly (string | null | undefined)[];
}

function matchTokens(value: string): string[] {
  return normalizeForMatch(value)
    .split(" ")
    .filter((token) => token.length >= 3);
}

/** Legal suffixes are shared by many companies and prove nothing on their own. */
const COMPANY_SUFFIXES = new Set([
  "ag",
  "co",
  "company",
  "corp",
  "corporation",
  "gmbh",
  "group",
  "holdings",
  "inc",
  "incorporated",
  "limited",
  "llc",
  "ltd",
  "plc",
  "sa",
]);

function companyTokens(value: string): string[] {
  return matchTokens(value).filter((token) => !COMPANY_SUFFIXES.has(token));
}

function resultText(result: TavilyResult): string {
  return normalizeForMatch(
    `${result.title}\n${result.url}\n${result.content}`,
  );
}

function containsPhrase(text: string, phrase: string): boolean {
  return phrase !== "" && ` ${text} `.includes(` ${phrase} `);
}

/**
 * The first result that is a LinkedIn profile and ties the person to one known
 * employer, or null. The returned URL is the canonical profile URL.
 */
export function selectLinkedInProfileUrl(
  results: readonly TavilyResult[],
  evidence: ProfileSelectionEvidence,
): string | null {
  const name = normalizeForMatch(evidence.fullName);
  if (name === "") return null;

  const companies = evidence.companies
    .map((company) => (company ? companyTokens(company) : []))
    .filter((tokens) => tokens.length > 0);
  if (companies.length === 0) return null;

  for (const result of results) {
    const parsed = parseLinkedInUrl(result.url, "profile");
    if (parsed.kind !== "profile" || parsed.url === null) continue;

    const text = resultText(result);
    if (!containsPhrase(text, name)) continue;

    const employerMatches = companies.some((tokens) =>
      tokens.every((token) => text.includes(` ${token} `)),
    );
    if (!employerMatches) continue;

    return parsed.url;
  }

  return null;
}
