import "server-only";

import { generatePlainText, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { emailDomain } from "@/lib/email/domain";
import {
  resultsCorpus,
  sourcesFromResults,
  trimResults,
  type TavilyResult,
} from "@/lib/providers/tavily-format";
import {
  getCompany,
  saveCompanyBio,
} from "@/lib/supabase/companies";
import { DataError } from "@/lib/supabase/pg-errors";
import { getLead, saveLeadBio } from "@/lib/supabase/leads";
import { withUsageFeature } from "@/lib/usage/context";

import { fitBio } from "./adjust";
import {
  COMPANY_BIO_INSTRUCTIONS,
  PERSON_BIO_INSTRUCTIONS,
  buildCompanyBioPrompt,
  buildPersonBioPrompt,
  companyBioQuery,
  personBioQuery,
} from "./prompts";

/** Why a bio could not be generated; the card turns this into specific copy. */
export type BioFailureReason =
  | "not_configured"
  | "search_failed"
  | "empty_results"
  | "model_failed"
  | "ungrounded";

export interface BioResult {
  bio: string | null;
  sources: string[];
  /** Null when a bio was produced or read from the cache. */
  reason: BioFailureReason | null;
}

function failedBio(reason: BioFailureReason): BioResult {
  // Never log names, emails, or search text; the reason and a provider kind
  // are enough to diagnose a failure from the server logs.
  console.error(`bio generation failed: ${reason}`);
  return { bio: null, sources: [], reason };
}

/** A provider error's short kind (e.g. "rate_limited") for the server log. */
function providerFailureLabel(error: unknown): string {
  if (error instanceof Error) {
    const kind = (error as { kind?: unknown }).kind;
    return typeof kind === "string" && kind !== "" ? kind : error.name;
  }
  return "unknown_error";
}

/** Domains that identify a person, not an employer; they make poor context. */
const PUBLIC_MAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "ymail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "aol.com",
  "gmx.com",
  "mail.com",
  "yandex.com",
]);

export { emailDomain };

function employerDomain(email: string | null): string | null {
  const domain = emailDomain(email);
  if (domain === null || PUBLIC_MAIL_DOMAINS.has(domain)) return null;
  return domain;
}

/** The host of a stored website URL, without `www.`. */
export function websiteDomain(website: string | null): string | null {
  if (website === null || website.trim() === "") return null;
  try {
    const host = new URL(website).hostname.toLowerCase();
    return host.replace(/^www\./, "");
  } catch {
    const bare = website
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split(/[/?#]/)[0];
    return bare === "" ? null : bare;
  }
}

/**
 * One Tavily search and one DeepSeek call, plus one condense rewrite when the
 * grounded answer is over the length limit; every failure degrades to a null
 * bio with a reason the card can show.
 */
async function runBioPipeline(input: {
  query: string;
  instructions: string;
  buildPrompt: (results: readonly TavilyResult[]) => string;
}): Promise<BioResult> {
  if (!isTavilyConfigured() || !isDeepseekConfigured()) {
    return failedBio("not_configured");
  }

  let results: TavilyResult[];
  try {
    const response = await searchTavily({ query: input.query, maxResults: 5 });
    results = trimResults(response.results);
  } catch (error) {
    console.error("bio search failed:", providerFailureLabel(error));
    return failedBio("search_failed");
  }

  if (results.length === 0) return failedBio("empty_results");

  let text: string;
  try {
    text = await generatePlainText({
      instructions: input.instructions,
      prompt: input.buildPrompt(results),
    });
  } catch (error) {
    console.error("bio model failed:", providerFailureLabel(error));
    return failedBio("model_failed");
  }

  const bio = await fitBio(text, resultsCorpus(results));
  if (bio === null) return failedBio("ungrounded");

  return { bio, sources: sourcesFromResults(results), reason: null };
}

/** A person's bio from their name and whatever is known. Stores nothing. */
export function writePersonBio(input: {
  fullName: string;
  company: string | null;
  domain: string | null;
}): Promise<BioResult> {
  const { fullName, company, domain } = input;
  return runBioPipeline({
    query: personBioQuery(fullName, company ?? domain),
    instructions: PERSON_BIO_INSTRUCTIONS,
    buildPrompt: (results) =>
      buildPersonBioPrompt({ fullName, company, domain, results }),
  });
}

/** A company's bio from its name and website domain. Stores nothing. */
export function writeCompanyBio(input: {
  name: string;
  domain: string | null;
}): Promise<BioResult> {
  return runBioPipeline({
    query: companyBioQuery(input.name, input.domain),
    instructions: COMPANY_BIO_INSTRUCTIONS,
    buildPrompt: (results) =>
      buildCompanyBioPrompt({
        companyName: input.name,
        website: input.domain,
        results,
      }),
  });
}

/**
 * Returns the lead's cached bio, or generates and caches one. A provider
 * failure returns `{ bio: null, reason }` so the profile can say what failed.
 * A stored bio is never replaced.
 */
export async function generateLeadBio(id: string): Promise<BioResult> {
  return withUsageFeature("lead_bio", () => readOrGenerateLeadBio(id));
}

async function readOrGenerateLeadBio(id: string): Promise<BioResult> {
  const lead = await getLead(id);
  if (lead === null) throw new DataError("lead_not_found");

  if (typeof lead.bio === "string" && lead.bio.trim() !== "") {
    return { bio: lead.bio, sources: [], reason: null };
  }

  const company = lead.company?.trim() ?? "";
  const companyContext = company === "" ? null : company;
  const domain = employerDomain(lead.email);

  const result = await writePersonBio({
    fullName: lead.full_name,
    company: companyContext,
    domain,
  });

  if (result.bio === null) return result;

  // Caching is best-effort: the bio was generated, so show it even when the
  // write fails; the backfill script or a later request generates it again.
  try {
    await saveLeadBio(id, result.bio, result.sources);
  } catch (error) {
    console.error(
      "saveLeadBio failed:",
      error instanceof Error ? error.message : "unknown_error",
    );
  }
  return result;
}

/**
 * Returns the company's cached bio, or generates and caches one. A provider
 * failure returns `{ bio: null, reason }` so the profile can say what failed.
 * A stored bio is never replaced.
 */
export async function generateCompanyBio(id: string): Promise<BioResult> {
  return withUsageFeature("company_bio", () => readOrGenerateCompanyBio(id));
}

async function readOrGenerateCompanyBio(id: string): Promise<BioResult> {
  const company = await getCompany(id);
  if (company === null) throw new DataError("company_not_found");

  if (typeof company.bio === "string" && company.bio.trim() !== "") {
    return { bio: company.bio, sources: [], reason: null };
  }

  const domain = websiteDomain(company.website);

  const result = await writeCompanyBio({ name: company.name, domain });

  if (result.bio === null) return result;

  // Caching is best-effort, as for a lead.
  try {
    await saveCompanyBio(id, result.bio, result.sources);
  } catch (error) {
    console.error(
      "saveCompanyBio failed:",
      error instanceof Error ? error.message : "unknown_error",
    );
  }
  return result;
}
