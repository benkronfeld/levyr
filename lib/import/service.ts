import "server-only";

import { AiProviderError, generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { lookupEmailCached } from "@/lib/finder/service";
import { isDisplayableStatus } from "@/lib/finder/types";
import {
  LEAD_EXTRACTION_INSTRUCTIONS,
  buildLeadExtractionPrompt,
  groundLeadExtraction,
  leadExtractionSchema,
  type GroundedLeadExtraction,
} from "@/lib/import/extract";
import { parseLinkedInUrl } from "@/lib/import/linkedin";
import {
  extractLeadFromSnippet,
  findExactLinkedInResult,
  linkedInPath,
} from "@/lib/import/profile";
import type { ImportNotice, LeadImportResult } from "@/lib/import/types";
import { ProviderError } from "@/lib/providers/http";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import type { TavilyResult } from "@/lib/providers/tavily-format";

/** The pasted URL itself is unusable (400). */
export class ImportUrlError extends Error {
  readonly code: "not_linkedin_url" | "wrong_url_kind";

  constructor(code: "not_linkedin_url" | "wrong_url_kind") {
    super(code);
    this.name = "ImportUrlError";
    this.code = code;
  }
}

/** The pasted page was not found, or nothing usable was read from it (422). */
export class ImportEmptyError extends Error {
  constructor(
    message = "No public details were found for that LinkedIn page.",
  ) {
    super(message);
    this.name = "ImportEmptyError";
  }
}

/**
 * Ten results, not five: the exact page usually ranks first but can sit a few
 * places down, and only the exact page is ever used.
 */
const SEARCH_RESULTS = 10;

function resolveUrl(raw: string): string {
  const parsed = parseLinkedInUrl(raw, "profile");
  if (parsed.kind === "wrong_kind") throw new ImportUrlError("wrong_url_kind");
  if (parsed.kind === "not_linkedin" || parsed.kind === "invalid") {
    throw new ImportUrlError("not_linkedin_url");
  }
  if (parsed.url === null) throw new ImportUrlError("not_linkedin_url");
  return parsed.url;
}

/**
 * The exact-page search for a LinkedIn profile. The query is the page slug
 * restricted to linkedin.com, and only the result whose URL is the pasted page
 * is accepted, so an import can never prefill the wrong person.
 */
async function findLinkedInPage(slug: string): Promise<TavilyResult> {
  if (!isTavilyConfigured()) {
    throw new ProviderError("tavily", "auth", "Tavily is not configured");
  }

  const { results } = await searchTavily({
    query: slug,
    includeDomains: ["linkedin.com"],
    maxResults: SEARCH_RESULTS,
  });

  const exact = findExactLinkedInResult(results, "profile", slug);
  if (exact === null) throw new ImportEmptyError();

  return exact;
}

function logDegraded(kind: string, error: unknown): void {
  const name =
    error instanceof AiProviderError || error instanceof ProviderError
      ? error.kind
      : error instanceof Error
        ? error.name
        : "unknown_error";
  console.error(`LinkedIn ${kind} extraction fell back to the snippet:`, name);
}

/**
 * The model reads the same single page the snippet parser read. A missing or
 * failing model is not an error: the deterministic snippet is used instead, so
 * the import works without DeepSeek and still works if a key is rejected.
 */
async function extractWithAi<T>(run: () => Promise<T>): Promise<T | null> {
  if (!isDeepseekConfigured()) return null;
  try {
    return await run();
  } catch (error) {
    logDegraded("lead", error);
    return null;
  }
}

function cleanProviderText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text === "" ? null : text.slice(0, 200);
}

/**
 * Import lead: one Tavily search for the exact profile page, then a grounded
 * DeepSeek extraction when the model is configured, falling back to the page's
 * own snippet. The email comes from the finder vendor by LinkedIn profile URL.
 * Saves no lead.
 */
export async function importLeadFromLinkedIn(
  rawUrl: string,
): Promise<LeadImportResult> {
  const url = resolveUrl(rawUrl);
  const slug = linkedInPath(url).slug;
  if (slug === null) throw new ImportUrlError("not_linkedin_url");

  const page = await findLinkedInPage(slug);
  const snippet = extractLeadFromSnippet(page);

  const ai = await extractWithAi<GroundedLeadExtraction>(async () => {
    const extracted = await generateJson({
      schema: leadExtractionSchema,
      instructions: LEAD_EXTRACTION_INSTRUCTIONS,
      prompt: buildLeadExtractionPrompt(url, [page]),
    });
    return groundLeadExtraction(extracted, [page]);
  });

  const fullName = ai?.full_name ?? snippet.full_name;
  let company = ai?.company ?? snippet.company;
  let jobTitle = ai?.job_title ?? snippet.job_title;
  const companyDomain = ai?.company_domain ?? null;

  if (fullName === null && company === null && jobTitle === null) {
    throw new ImportEmptyError();
  }

  const notices: ImportNotice[] = [];
  let email: string | null = null;
  let emailStatus: "valid" | "accept_all" | null = null;

  try {
    const lookup = await lookupEmailCached({
      fullName,
      linkedinHandle: slug,
      domain: companyDomain,
      company,
    });

    if (isDisplayableStatus(lookup.status) && lookup.email !== null) {
      email = lookup.email;
      emailStatus = lookup.status;
    } else {
      notices.push("email_not_found");
    }

    // A vendor may resolve the employer and position from the profile itself;
    // it is the better source when the page snippet does not state them.
    company = company ?? cleanProviderText(lookup.company);
    jobTitle = jobTitle ?? cleanProviderText(lookup.position);
  } catch (error) {
    notices.push(
      error instanceof ProviderError && error.kind === "no_result"
        ? "email_not_found"
        : "email_lookup_failed",
    );
  }

  return {
    full_name: fullName,
    linkedin_url: url,
    company,
    job_title: jobTitle,
    email,
    email_status: emailStatus,
    sources: [page.url],
    notices,
  };
}
