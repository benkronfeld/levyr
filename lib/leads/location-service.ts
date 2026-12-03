import "server-only";

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import {
  buildLeadAutofillPrompt,
  cleanAutoText,
  groundLocation,
  leadAutofillQuery,
  LEAD_AUTOFILL_INSTRUCTIONS,
} from "@/lib/autofill/prompts";
import { leadAutofillExtractionSchema } from "@/lib/autofill/schema";
import {
  buildLeadExtractionPrompt,
  groundLeadExtraction,
  leadExtractionSchema,
  LEAD_EXTRACTION_INSTRUCTIONS,
} from "@/lib/import/extract";
import { parseLinkedInUrl } from "@/lib/import/linkedin";
import { searchLinkedInProfilePage } from "@/lib/import/linkedin-page";
import { extractLeadFromSnippet, linkedInPath } from "@/lib/import/profile";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { resultsCorpus, trimResults } from "@/lib/providers/tavily-format";

/** A general web search is the backup, not the primary source. */
const WEB_RESULTS = 6;

function errorLabel(error: unknown): string {
  if (error instanceof Error) {
    const kind = (error as { kind?: unknown }).kind;
    if (typeof kind === "string" && kind !== "") return kind;
    return error.name;
  }
  return "unknown_error";
}

function logFailure(operation: string, error: unknown): void {
  console.error(`lead location ${operation} failed:`, errorLabel(error));
}

/**
 * The city and state from the lead's own LinkedIn profile page, or null when
 * the lead has no usable profile URL, the exact page is not found, or the page
 * states no location. The page's own location line is the deterministic floor;
 * a grounded model read of the same page is preferred when available.
 */
export async function findLinkedInProfileLocation(
  linkedinUrl: string | null,
): Promise<string | null> {
  if (linkedinUrl === null) return null;

  const parsed = parseLinkedInUrl(linkedinUrl, "profile");
  if (parsed.kind !== "profile" || parsed.url === null) return null;

  const path = linkedInPath(parsed.url);
  if (path.kind !== "profile" || path.slug === null) return null;

  let page;
  try {
    page = await searchLinkedInProfilePage(path.slug);
  } catch (error) {
    logFailure("LinkedIn lookup", error);
    return null;
  }
  if (page === null) return null;

  const snippetLocation = extractLeadFromSnippet(page).location;
  if (!isDeepseekConfigured()) return snippetLocation;

  try {
    const extracted = await generateJson({
      schema: leadExtractionSchema,
      instructions: LEAD_EXTRACTION_INSTRUCTIONS,
      prompt: buildLeadExtractionPrompt(parsed.url, [page]),
    });
    return groundLeadExtraction(extracted, [page]).location ?? snippetLocation;
  } catch (error) {
    logFailure("LinkedIn extraction", error);
    return snippetLocation;
  }
}

/**
 * One general Tavily search for a person's city and state, used only when the
 * LinkedIn page has no location. Every value is grounded in the search results;
 * a provider failure or an ungrounded answer is null, never a guess.
 */
export async function findWebLocation(input: {
  fullName: string | null;
  company: string | null;
  email: string | null;
}): Promise<string | null> {
  if (input.fullName === null || input.fullName.trim() === "") return null;
  if (!isTavilyConfigured() || !isDeepseekConfigured()) return null;

  try {
    const response = await searchTavily({
      query: leadAutofillQuery({
        full_name: input.fullName,
        company: input.company,
        email: input.email,
      }),
      maxResults: WEB_RESULTS,
    });
    const results = trimResults(response.results);
    if (results.length === 0) return null;

    const extraction = await generateJson({
      schema: leadAutofillExtractionSchema,
      instructions: LEAD_AUTOFILL_INSTRUCTIONS,
      prompt: buildLeadAutofillPrompt({
        fullName: input.fullName,
        company: input.company,
        results,
      }),
    });

    return groundLocation(
      cleanAutoText(extraction.location ?? null, 200),
      resultsCorpus(results),
    );
  } catch (error) {
    logFailure("web lookup", error);
    return null;
  }
}
