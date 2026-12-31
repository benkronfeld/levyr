import "server-only";

import { findCompanyData } from "@/lib/finder/wondev-company";
import { parseLinkedInUrl } from "@/lib/import/linkedin";
import { completeLocation } from "@/lib/location/complete";
import { reportProgress } from "@/lib/progress/report";
import { COMPANY_STAGES } from "@/lib/progress/stages";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";

import { findCompanyFacts, fullerLocation } from "./enrich";
import { searchWebsite } from "./ensure";
import type { CompanyIdentifier } from "./find-schema";
import { linkedInPageSize } from "./size";

/**
 * Everything Find company fills, from a name and one identifier. It reads and
 * writes nothing saved, so the app and the demo share it.
 */

export interface CompanyResearch {
  website: string | null;
  location: string | null;
  industry: string | null;
  size: string | null;
  linkedin_url: string | null;
}

const STATED_WEBSITE =
  /\bwebsite\b[\s:*\[\]-]{0,8}(https?:\/\/[^\s)\]|<>"']+|(?:[a-z0-9-]+\.)+[a-z]{2,}\b)/i;

/** The website a LinkedIn company page's search snippet states, if any. */
export function statedWebsite(content: string): string | null {
  const raw = STATED_WEBSITE.exec(content)?.[1];
  if (raw === undefined) return null;
  try {
    const host = new URL(raw.includes("://") ? raw : `https://${raw}`).hostname
      .toLowerCase()
      .replace(/^www\./, "");
    // A shortened or LinkedIn address is not the company's site.
    return !host.includes(".") || /(^|\.)(linkedin\.com|lnkd\.in|bit\.ly)$/.test(host)
      ? null
      : `https://${host}`;
  } catch {
    return null;
  }
}

const pageKey = (url: string) =>
  parseLinkedInUrl(url, "company").url?.toLowerCase() ?? null;

/** What a search says the website on this exact LinkedIn page is. */
async function websiteOnPage(url: string): Promise<string | null> {
  if (!isTavilyConfigured()) return null;
  try {
    const { results } = await searchTavily({
      query: `${url.split("/").pop()} LinkedIn company website`,
      maxResults: 6,
      includeDomains: ["linkedin.com"],
    });
    for (const result of results) {
      if (pageKey(result.url) !== pageKey(url)) continue;
      const website = statedWebsite(result.content);
      if (website !== null) return website;
    }
  } catch (error) {
    console.error(
      "company page search failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
  }
  return null;
}

/** A website found by name, dropped when its record names another page. */
async function websiteByName(
  name: string,
  page: string,
): Promise<string | null> {
  try {
    const { website } = await searchWebsite({ name, people: [], row: null });
    if (website === null) return null;
    const record = await findCompanyData({
      domain: new URL(website).hostname.replace(/^www\./, ""),
    });
    return record?.linkedin_url &&
      pageKey(record.linkedin_url) !== pageKey(page)
      ? null
      : website;
  } catch (error) {
    console.error(
      "company website search failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return null;
  }
}

export async function researchCompany(input: {
  name: string;
  identifier: CompanyIdentifier;
}): Promise<CompanyResearch> {
  const { name, identifier } = input;
  const page =
    identifier.kind === "linkedin"
      ? identifier.url
      : (identifier.linkedin ?? null);
  // The finder's record of the page given is the company asked for.
  const record =
    page === null ? null : await findCompanyData({ linkedin_url: page });
  let website: string | null;
  if (identifier.kind === "domain") website = `https://${identifier.domain}`;
  else if (record?.domain) website = `https://${record.domain}`;
  else {
    website =
      (await websiteOnPage(identifier.url)) ??
      (await websiteByName(name, identifier.url));
  }

  reportProgress(COMPANY_STAGES.details);
  const facts =
    website === null
      ? null
      : await findCompanyFacts({
          name,
          website,
          skipLinkedIn: page !== null,
          linkedinUrl: page,
        });
  // With no website to research, the page given is still read for its size.
  const pageSize =
    facts === null && page !== null ? await linkedInPageSize(page) : null;
  const industry = facts?.industry ?? record?.industry ?? null;
  return {
    website,
    location: await completeLocation(
      fullerLocation(record?.location ?? null, facts?.location ?? null),
      { context: input.name ?? website, unresolved: "blank" },
    ),
    industry,
    size: facts?.size ?? pageSize ?? record?.size ?? null,
    linkedin_url: page ?? facts?.linkedin_url ?? null,
  };
}

/** False when the search came back with nothing to show about the company. */
export function foundDetails(research: CompanyResearch): boolean {
  return Boolean(research.location || research.industry || research.size);
}
