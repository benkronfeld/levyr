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
import { createCompany } from "@/lib/supabase/companies";
import type { CompanyRow } from "@/lib/companies/types";

/** One search per add; the same breadth the table autofill uses. */
const SEARCH_RESULTS = 6;

function providerFailureLabel(error: unknown): string {
  if (error instanceof Error) {
    const kind = (error as { kind?: unknown }).kind;
    if (typeof kind === "string" && kind !== "") return kind;
    return error.name;
  }
  return "unknown_error";
}

/** Logs only the operation and a provider kind; no company or search text. */
function logFailure(operation: string, error: unknown): void {
  console.error(
    `add company ${operation} failed: ${providerFailureLabel(error)}`,
  );
}

/** The host a stored website URL points at, without `www.`. */
function websiteHost(website: string): string | null {
  try {
    const host = new URL(website).hostname.toLowerCase().replace(/^www\./, "");
    return host === "" ? null : host;
  } catch {
    return null;
  }
}

/**
 * Adds one company from a name and its website. The website is the identity the
 * user supplied; location and employee-count band come from one grounded Tavily
 * search and a DeepSeek extraction — the same pipeline the bio and table
 * autofill features use. A missing key, a provider failure, or an ungrounded
 * answer leaves those fields empty rather than guessing, and never fails the
 * add.
 */
export async function addCompanyFromWebsite(input: {
  name: string;
  website: string;
  list_id: string;
}): Promise<CompanyRow> {
  let location: string | null = null;
  let size: string | null = null;

  const host = websiteHost(input.website);

  if (host !== null && isTavilyConfigured() && isDeepseekConfigured()) {
    try {
      const response = await searchTavily({
        query: companyAutofillQuery({
          name: input.name,
          website: input.website,
          location: null,
        }),
        maxResults: SEARCH_RESULTS,
      });
      const results = trimResults(response.results);

      if (results.length > 0) {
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

        const corpus = resultsCorpus(results);
        location = groundLocation(
          cleanAutoText(extraction.location, 200),
          corpus,
        );
        size = groundSize(cleanAutoText(extraction.size, 100), corpus);
      }
    } catch (error) {
      logFailure("enrichment", error);
    }
  }

  return createCompany({
    name: input.name,
    website: input.website,
    location,
    size,
    list_id: input.list_id,
  });
}
