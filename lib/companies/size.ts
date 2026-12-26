import "server-only";

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import {
  buildCompanyAutofillPrompt,
  cleanAutoText,
  COMPANY_AUTOFILL_INSTRUCTIONS,
  groundSize,
} from "@/lib/autofill/prompts";
import { companyAutofillExtractionSchema } from "@/lib/autofill/schema";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import {
  resultsCorpus,
  trimResults,
  type TavilyResult,
} from "@/lib/providers/tavily-format";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { withUsageFeature } from "@/lib/usage/context";

import { readLinkedInCompanyUrl, readLinkedInSize } from "./linkedin-size";

function websiteHost(website: string | null): string | null {
  if (website === null) return null;
  try {
    return new URL(website).hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

/**
 * Search results for a company's LinkedIn page, restricted to linkedin.com; the
 * pages themselves are never fetched. Empty on any failure.
 */
export async function searchLinkedInCompany(
  name: string,
  website: string | null,
): Promise<TavilyResult[]> {
  if (!isTavilyConfigured()) return [];
  try {
    const response = await searchTavily({
      query: `"${name}" ${websiteHost(website) ?? ""} LinkedIn company size employees`,
      maxResults: 6,
      includeDomains: ["linkedin.com"],
    });
    return response.results;
  } catch (error) {
    console.error(
      "company linkedin search failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return [];
  }
}

/** The company's LinkedIn page address stated by those results, else null. */
export function companyLinkedInUrl(
  results: readonly TavilyResult[],
  name: string,
  website: string | null,
): string | null {
  return readLinkedInCompanyUrl(results, name, websiteHost(website));
}

/**
 * A company's employee-count band: its LinkedIn page's search snippet first,
 * then `webSize` (what a general search already grounded), then one search
 * about headcount for a company with a known website. Never a guess, and never
 * throws.
 */
export async function findCompanySize(input: {
  name: string;
  website: string | null;
  webSize?: string | null;
  /** Results of `searchLinkedInCompany`, so it is not searched twice. */
  linkedin?: readonly TavilyResult[];
}): Promise<string | null> {
  const known = input.webSize ?? null;
  if (!isTavilyConfigured()) return known;
  const host = websiteHost(input.website);

  try {
    const linkedin =
      input.linkedin ??
      (await searchLinkedInCompany(input.name, input.website));
    const stated = readLinkedInSize(linkedin, input.name, host);
    if (stated !== null) return stated;
    if (known !== null || host === null || !isDeepseekConfigured()) {
      return known;
    }

    const response = await searchTavily({
      query: `"${input.name}" ${host} number of employees`,
      maxResults: 6,
    });
    const results = trimResults(response.results);
    if (results.length === 0) return null;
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
    return groundSize(
      cleanAutoText(extraction.size, 100),
      resultsCorpus(results),
    );
  } catch (error) {
    console.error(
      "company size lookup failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return known;
  }
}

/** Fills a saved company's blank size; a typed value is never overwritten. */
export async function fillCompanySize(id: string): Promise<void> {
  const { data } = await supabaseAdmin()
    .from("companies")
    .select("name,website,size")
    .eq("id", id)
    .maybeSingle();
  const row = data as {
    name: string;
    website: string | null;
    size: string | null;
  } | null;
  // Without a website there is nothing to tell namesakes apart.
  if (row === null || row.size || !row.website) return;

  const size = await withUsageFeature("add_company", () =>
    findCompanySize(row),
  );
  if (size === null) return;
  const { error } = await supabaseAdmin()
    .from("companies")
    .update({ size })
    .eq("id", id)
    .is("size", null);
  if (error) throw new Error(`saving company size failed: ${error.message}`);
}
