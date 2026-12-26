import "server-only";

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import {
  buildCompanyAutofillPrompt,
  cleanAutoText,
  COMPANY_AUTOFILL_INSTRUCTIONS,
  companyAutofillQuery,
  groundLocation,
  groundSize,
} from "@/lib/autofill/prompts";
import { companyAutofillExtractionSchema } from "@/lib/autofill/schema";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { resultsCorpus, trimResults } from "@/lib/providers/tavily-format";
import { getCompany, updateCompany } from "@/lib/supabase/companies";
import { withUsageFeature } from "@/lib/usage/context";

import { readLinkedInSize } from "./linkedin-size";
import {
  companyLinkedInUrl,
  findCompanySize,
  searchLinkedInCompany,
} from "./size";

/** One search per company; the same breadth the table autofill uses. */
const SEARCH_RESULTS = 6;

/** The host a website URL points at, without `www.`. */
function websiteHost(website: string): string | null {
  try {
    const host = new URL(website).hostname.toLowerCase().replace(/^www\./, "");
    return host === "" ? null : host;
  } catch {
    return null;
  }
}

/**
 * Location, industry, LinkedIn page and employee-count band for a company at a known website, from one
 * grounded search and extraction. A missing key, a provider failure, or an
 * ungrounded answer leaves a field null rather than guessing.
 */
export async function findCompanyFacts(input: {
  name: string;
  website: string;
  /** The record already has a size, so none is looked up. */
  skipSize?: boolean;
  /** The record already has a LinkedIn page. */
  skipLinkedIn?: boolean;
  /** The owner's tag names, for the research to pick from. */
  existingTags?: readonly string[];
}): Promise<{
  location: string | null;
  size: string | null;
  industry: string | null;
  linkedin_url: string | null;
  tags: string[] | null;
}> {
  const empty = {
    location: null,
    size: null,
    industry: null,
    linkedin_url: null,
    tags: null,
  };
  const host = websiteHost(input.website);
  if (host === null || !isTavilyConfigured() || !isDeepseekConfigured()) {
    return empty;
  }

  try {
    const response = await searchTavily({
      query: companyAutofillQuery({ ...input, location: null }),
      maxResults: SEARCH_RESULTS,
    });
    const results = trimResults(response.results);
    if (results.length === 0) return empty;

    const extraction = await generateJson({
      schema: companyAutofillExtractionSchema,
      instructions: COMPANY_AUTOFILL_INSTRUCTIONS,
      prompt: buildCompanyAutofillPrompt({
        companyName: input.name,
        website: host,
        location: null,
        results,
        existingTags: input.existingTags,
      }),
    });

    const corpus = resultsCorpus(results);
    const linkedin =
      input.skipSize && input.skipLinkedIn
        ? []
        : await searchLinkedInCompany(input.name, input.website);
    const facts = {
      tags: extraction.tags ?? null,
      linkedin_url: input.skipLinkedIn
        ? null
        : companyLinkedInUrl(
            [...linkedin, ...results],
            input.name,
            input.website,
          ),
      industry: cleanAutoText(extraction.industry ?? null, 100),
      location: groundLocation(
        cleanAutoText(extraction.location, 200),
        corpus,
      ),
      size: input.skipSize
        ? null
        : await findCompanySize({
            name: input.name,
            website: input.website,
            linkedin,
            webSize: groundSize(cleanAutoText(extraction.size, 100), corpus),
          }),
    };
    await fillGaps(facts, input, host);
    return facts;
  } catch (error) {
    // Only the error's name; no company or search text.
    console.error(
      "company enrichment failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return empty;
  }
}

interface Facts {
  location: string | null;
  size: string | null;
  industry: string | null;
  linkedin_url: string | null;
}

/**
 * A second, differently worded look for what the first one missed. Each part
 * keeps what it has when its search fails.
 */
async function fillGaps(
  facts: Facts,
  input: {
    name: string;
    website: string;
    skipSize?: boolean;
    skipLinkedIn?: boolean;
  },
  host: string,
): Promise<void> {
  const wantsSize = !input.skipSize && facts.size === null;
  const wantsLinkedIn = !input.skipLinkedIn && facts.linkedin_url === null;
  if (wantsSize || wantsLinkedIn) {
    try {
      const { results } = await searchTavily({
        query: `${input.name} ${host} company page followers employees`,
        maxResults: 10,
        includeDomains: ["linkedin.com"],
      });
      if (wantsLinkedIn) {
        facts.linkedin_url = companyLinkedInUrl(
          results,
          input.name,
          input.website,
        );
      }
      if (wantsSize) {
        facts.size = readLinkedInSize(results, input.name, host);
      }
    } catch (error) {
      console.error(
        "company second linkedin search failed:",
        error instanceof Error ? error.name : "unknown_error",
      );
    }
  }

  if (facts.location !== null && facts.industry !== null) return;
  try {
    const response = await searchTavily({
      query: `"${input.name}" ${host} headquarters industry about`,
      maxResults: SEARCH_RESULTS,
    });
    const results = trimResults(response.results);
    if (results.length === 0) return;
    const extraction = await generateJson({
      schema: companyAutofillExtractionSchema,
      instructions: COMPANY_AUTOFILL_INSTRUCTIONS,
      prompt: buildCompanyAutofillPrompt({
        companyName: input.name,
        website: host,
        location: null,
        results,
      }),
    });
    facts.location ??= groundLocation(
      cleanAutoText(extraction.location, 200),
      resultsCorpus(results),
    );
    facts.industry ??= cleanAutoText(extraction.industry ?? null, 100);
  } catch (error) {
    console.error(
      "company second search failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
  }
}

/** Researches an industry or LinkedIn page left blank on a hand-added company. */
export async function fillCompanyFacts(id: string): Promise<void> {
  const company = await getCompany(id);
  if (company === null || !company.website) return;
  if (company.industry && company.linkedin_url) return;
  const { name, website } = company;
  const facts = await withUsageFeature("add_company", () =>
    findCompanyFacts({
      name,
      website,
      skipSize: true,
      skipLinkedIn: Boolean(company.linkedin_url),
    }),
  );
  // Only blank fields are written.
  const patch: { industry?: string; linkedin_url?: string } = {};
  if (!company.industry && facts.industry !== null) {
    patch.industry = facts.industry;
  }
  if (!company.linkedin_url && facts.linkedin_url !== null) {
    patch.linkedin_url = facts.linkedin_url;
  }
  if (Object.keys(patch).length > 0) {
    // Only the keys given are written.
    await updateCompany(id, patch as Parameters<typeof updateCompany>[1]);
  }
}
