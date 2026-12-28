import "server-only";

import { AiProviderError, generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { isDisplayableStatus } from "@/lib/finder/types";
import {
  LEAD_EXTRACTION_INSTRUCTIONS,
  buildLeadExtractionPrompt,
  groundLeadExtraction,
  leadExtractionSchema,
  type GroundedLeadExtraction,
} from "@/lib/import/extract";
import { parseLinkedInUrl } from "@/lib/import/linkedin";
import { searchLinkedInProfilePage } from "@/lib/import/linkedin-page";
import { extractLeadFromSnippet, linkedInPath } from "@/lib/import/profile";
import type { ImportNotice, LeadImportResult } from "@/lib/import/types";
import { findEmployerEmail } from "@/lib/leads/employer-email";
import { findWebLocation } from "@/lib/leads/location-service";
import { ProviderError } from "@/lib/providers/http";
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
 * The exact-page search for a LinkedIn profile. Only the result whose URL is
 * the pasted page is accepted, so an import can never prefill the wrong person.
 */
async function findLinkedInPage(slug: string): Promise<TavilyResult> {
  const page = await searchLinkedInProfilePage(slug);
  if (page === null) throw new ImportEmptyError();
  return page;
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
 * own snippet. When the profile states no location, one general web search is
 * used as a backup. The email comes from the finder by name and the employer's
 * profile link or by name and domain, and what it states about the role wins.
 * `fallbackName` fills the name only when the page states none. Saves no lead.
 */
export async function importLeadFromLinkedIn(
  rawUrl: string,
  fallbackName: string | null = null,
  /** `email: false` skips the paid finder. */
  options: { email?: boolean } = {},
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

  const fullName =
    ai?.full_name ??
    snippet.full_name ??
    cleanProviderText(fallbackName ?? undefined);
  let company = ai?.company ?? snippet.company;
  let jobTitle = ai?.job_title ?? snippet.job_title;
  let location = ai?.location ?? snippet.location;
  const companyDomain = ai?.company_domain ?? null;

  if (fullName === null && company === null && jobTitle === null) {
    throw new ImportEmptyError();
  }

  const notices: ImportNotice[] = [];
  let email: string | null = null;
  let emailStatus: "valid" | "accept_all" | null = null;

  // Looked for beside the email when the employer to search with is known.
  const locating =
    location === null && company !== null
      ? findWebLocation({ fullName, company, email: null })
      : null;

  if (options.email !== false && fullName !== null) {
    const { lookup, failed, profile } = await findEmployerEmail({
      fullName,
      company,
      linkedinUrl: url,
      knownDomain: companyDomain,
      job_title: jobTitle,
      location,
    });
    if (
      lookup !== null &&
      isDisplayableStatus(lookup.status) &&
      lookup.email !== null
    ) {
      email = lookup.email;
      emailStatus = lookup.status;
    } else {
      notices.push(failed ? "email_lookup_failed" : "email_not_found");
    }
    // The finder's record is of the current role; the page's can be an old one.
    company = cleanProviderText(profile?.company) ?? company;
    jobTitle =
      cleanProviderText(profile?.position) ??
      jobTitle ??
      cleanProviderText(lookup?.position);
    location = cleanProviderText(profile?.location) ?? location;
  }

  // The profile is the primary source; the web is a backup only when the
  // profile states no location.
  if (location === null) {
    location = await (locating ??
      findWebLocation({ fullName, company, email }));
  }

  return {
    full_name: fullName,
    linkedin_url: url,
    company,
    job_title: jobTitle,
    location,
    email,
    email_status: emailStatus,
    sources: [page.url],
    notices,
  };
}
