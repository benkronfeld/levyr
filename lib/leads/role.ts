import "server-only";

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import {
  buildLeadAutofillPrompt,
  cleanAutoText,
  LEAD_AUTOFILL_INSTRUCTIONS,
} from "@/lib/autofill/prompts";
import { leadAutofillExtractionSchema } from "@/lib/autofill/schema";
import { groundLeadExtraction } from "@/lib/import/extract";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { trimResults } from "@/lib/providers/tavily-format";

export interface Role {
  job_title: string | null;
  location: string | null;
}

/**
 * Fills a blank job title or city from one search for the person at their
 * employer, grounded in the results. Never throws: a failure leaves the blanks.
 */
export async function fillRole<T extends Role>(
  fullName: string,
  company: string | null,
  found: T,
  ask: typeof generateJson = generateJson,
): Promise<T> {
  // A profile headline can be only the employer's name, which is no title.
  if (
    company !== null &&
    found.job_title?.trim().toLowerCase() === company.trim().toLowerCase()
  ) {
    found = { ...found, job_title: null };
  }
  if (company === null || (found.job_title && found.location)) return found;
  if (!isTavilyConfigured() || !isDeepseekConfigured()) return found;
  try {
    const response = await searchTavily({
      query: `"${fullName}" ${company} job title`,
      maxResults: 8,
    });
    const results = trimResults(response.results, { limit: 8 });
    if (results.length === 0) return found;
    const extraction = await ask({
      schema: leadAutofillExtractionSchema,
      instructions: LEAD_AUTOFILL_INSTRUCTIONS,
      prompt: buildLeadAutofillPrompt({ fullName, company, results }),
    });
    const grounded = groundLeadExtraction(
      {
        full_name: null,
        company: null,
        job_title: cleanAutoText(extraction.job_title, 200),
        location: cleanAutoText(extraction.location, 200),
        company_domain: null,
      },
      results,
    );
    return {
      ...found,
      job_title: found.job_title ?? grounded.job_title,
      location: found.location ?? grounded.location,
    };
  } catch (error) {
    console.error(
      "role search failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return found;
  }
}
