import "server-only";

import { generateJson, isAiConfigured } from "@/lib/ai/engine";
import {
  buildCompanyAutofillPrompt,
  cleanAutoText,
  COMPANY_AUTOFILL_INSTRUCTIONS,
  companyAutofillQuery,
  groundLocation,
  groundSize,
} from "@/lib/autofill/prompts";
import { companyAutofillExtractionSchema } from "@/lib/autofill/schema";
import { findCompanyData } from "@/lib/finder/wondev-company";
import { completeLocation } from "@/lib/location/complete";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import {
  resultsCorpus,
  trimResults,
  type TavilyResult,
} from "@/lib/providers/tavily-format";
import { getCompany, updateCompany } from "@/lib/supabase/companies";
import { withUsageFeature } from "@/lib/usage/context";

import { readLinkedInSize, readPageSize } from "./linkedin-size";
import {
  companyLinkedInUrl,
  findCompanySize,
  linkedInPageSize,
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

/** The general search and the model's read of it; empty when either fails. */
async function readWeb(input: {
  name: string;
  website: string;
  host: string;
  query?: string;
}) {
  const nothing = { results: [], extraction: null };
  if (!isTavilyConfigured() || !isAiConfigured()) return nothing;
  try {
    const response = await searchTavily({
      query: input.query ?? companyAutofillQuery({ ...input, location: null }),
      maxResults: SEARCH_RESULTS,
    });
    const results = trimResults(response.results);
    if (results.length === 0) return nothing;
    const extraction = await generateJson({
      schema: companyAutofillExtractionSchema,
      instructions: COMPANY_AUTOFILL_INSTRUCTIONS,
      prompt: buildCompanyAutofillPrompt({
        companyName: input.name,
        website: input.host,
        location: null,
        results,
      }),
    });
    return { results, extraction };
  } catch (error) {
    // Only the error's name; no company or search text.
    console.error(
      "company web read failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return nothing;
  }
}

/**
 * Location, industry, LinkedIn page and employee-count band for a company at a
 * known website. The finder's company record for that domain and one grounded
 * web read run side by side; more searches are made only for what both left
 * blank. A missing key, a provider failure, or an ungrounded answer leaves a
 * field null rather than guessing.
 */
export async function findCompanyFacts(input: {
  name: string;
  website: string;
  /** The record already has a size, so none is looked up. */
  skipSize?: boolean;
  /** The record already has a LinkedIn page. */
  skipLinkedIn?: boolean;
  /** The company's LinkedIn page, when already known. */
  linkedinUrl?: string | null;
}): Promise<Facts> {
  const host = websiteHost(input.website);
  if (host === null) {
    return {
      location: null,
      size: null,
      industry: null,
      linkedin_url: null,
    };
  }

  const [data, web] = await Promise.all([
    findCompanyData({ domain: host }),
    readWeb({ ...input, host }),
  ]);
  const corpus = resultsCorpus(web.results);
  // The company's own LinkedIn page outranks the record's size.
  const page = input.linkedinUrl ?? data?.linkedin_url ?? null;
  const pageSize =
    input.skipSize || page === null ? null : await linkedInPageSize(page);
  const facts = {
    // The model's short label ("Fintech") reads better than the record's.
    industry:
      cleanAutoText(web.extraction?.industry ?? null, 100) ??
      data?.industry ??
      null,
    // A record naming only a city or a country gives way to a fuller reading.
    location: fullerLocation(
      data?.location ?? null,
      groundLocation(
        cleanAutoText(web.extraction?.location ?? null, 200),
        corpus,
      ),
    ),
    size: input.skipSize ? null : (pageSize ?? data?.size ?? null),
    linkedin_url: input.skipLinkedIn ? null : (data?.linkedin_url ?? null),
  };
  await fillGaps(facts, { ...input, page }, host, web.results, {
    size: groundSize(
      cleanAutoText(web.extraction?.size ?? null, 100),
      corpus,
    ),
  });
  // A page found only now still has the last word on size.
  if (!input.skipSize && page === null && facts.linkedin_url !== null) {
    facts.size = (await linkedInPageSize(facts.linkedin_url)) ?? facts.size;
  }
  // Formatted last, so grounding and the fuller reading saw the raw words.
  facts.location = await completeLocation(facts.location, {
    context: input.name,
    unresolved: "blank",
  });
  return facts;
}

export function fullerLocation(
  record: string | null,
  web: string | null,
): string | null {
  if (record?.includes(",")) return record;
  return web ?? record;
}

interface Facts {
  location: string | null;
  size: string | null;
  industry: string | null;
  linkedin_url: string | null;
}

/**
 * Looks for what is still blank: the company's LinkedIn page for its size and
 * address, and a differently worded search for its city and industry. Both run
 * at once, and each part keeps what it has when its search fails.
 */
async function fillGaps(
  facts: Facts,
  input: {
    name: string;
    website: string;
    skipSize?: boolean;
    skipLinkedIn?: boolean;
    page: string | null;
  },
  host: string,
  results: readonly TavilyResult[],
  web: { size: string | null },
): Promise<void> {
  const wantsSize = () => !input.skipSize && facts.size === null;
  const wantsLinkedIn = () =>
    !input.skipLinkedIn && facts.linkedin_url === null;

  const fromLinkedIn = async () => {
    if (!isTavilyConfigured() || (!wantsSize() && !wantsLinkedIn())) return;
    const linkedin = await searchLinkedInCompany(input.name, input.website);
    if (wantsLinkedIn()) {
      facts.linkedin_url = companyLinkedInUrl(
        [...linkedin, ...results],
        input.name,
        input.website,
      );
    }
    if (wantsSize()) {
      facts.size = await findCompanySize({
        name: input.name,
        website: input.website,
        linkedin,
        webSize: web.size,
        // Already read above when it was known.
        page: input.page === null ? facts.linkedin_url : null,
      });
    }
    if (!wantsSize() && !wantsLinkedIn()) return;
    try {
      const second = await searchTavily({
        query: `${input.name} ${host} company page followers employees`,
        maxResults: 10,
        includeDomains: ["linkedin.com"],
      });
      if (wantsLinkedIn()) {
        facts.linkedin_url = companyLinkedInUrl(
          second.results,
          input.name,
          input.website,
        );
      }
      if (wantsSize()) {
        const known = input.page ?? facts.linkedin_url;
        facts.size =
          known === null
            ? readLinkedInSize(second.results, input.name, host)
            : readPageSize(second.results, known);
      }
    } catch (error) {
      console.error(
        "company second linkedin search failed:",
        error instanceof Error ? error.name : "unknown_error",
      );
    }
  };

  const fromWeb = async () => {
    if (facts.location !== null && facts.industry !== null) return;
    const again = await readWeb({
      name: input.name,
      website: input.website,
      host,
      query: `"${input.name}" ${host} headquarters industry about`,
    });
    if (again.extraction === null) return;
    facts.location ??= groundLocation(
      cleanAutoText(again.extraction.location, 200),
      resultsCorpus(again.results),
    );
    facts.industry ??= cleanAutoText(again.extraction.industry ?? null, 100);
  };

  await Promise.all([fromLinkedIn(), fromWeb()]);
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
