import "server-only";

import { generatePlainText, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { fetchCompanyName } from "@/lib/companies/site-name-service";
import {
  resultsCorpus,
  sourcesFromResults,
  trimResults,
} from "@/lib/providers/tavily-format";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { DataError } from "@/lib/supabase/pg-errors";
import {
  findFoundEmail,
  getFoundEmail,
  insertFoundEmail,
  saveFoundEmailBio,
  type FoundEmailRow,
} from "@/lib/supabase/found-emails";
import { createLead, saveLeadBio } from "@/lib/supabase/leads";
import type { LeadRow } from "@/lib/leads/types";

import { fitBio } from "@/lib/bio/adjust";

import { BIO_INSTRUCTIONS, buildBioPrompt } from "./bio";
import { bioSearchQuery } from "./domain";
import { emailFinderProvider } from "./provider";
import {
  isDisplayableStatus,
  toDisplayStatus,
  type EmailFinderInput,
  type EmailFinderResult,
  type FinderLookup,
  type FinderStatus,
} from "./types";

/** The stored row mapped for the Finder page; hidden lookups null the email. */
export function toFinderLookup(row: FoundEmailRow): FinderLookup {
  const visible =
    isDisplayableStatus(row.hunter_status) && row.email !== null;

  return {
    id: row.id,
    full_name: row.full_name,
    domain: row.domain,
    email: visible ? row.email : null,
    status: visible ? toDisplayStatus(row.hunter_status) : null,
    bio: visible ? row.bio : null,
    bio_sources: visible && Array.isArray(row.bio_sources) ? row.bio_sources : [],
    hidden: !visible,
    looked_up_at: row.looked_up_at,
    persisted: true,
  };
}

/** A raw email answer, used by import where the display rules do not apply. */
export interface EmailLookup {
  email: string | null;
  status: FinderStatus;
  domain: string | null;
  position?: string | null;
  company?: string | null;
}

function rawFromRow(row: FoundEmailRow): EmailLookup {
  return {
    email: row.email,
    status: row.hunter_status ?? "unknown",
    domain: row.domain,
    position: null,
    company: null,
  };
}

/**
 * Looks up an email through the provider, reusing the cache when a name and
 * domain are both known. Caching is best-effort here: a cache write must not
 * fail an import.
 *
 * A LinkedIn profile URL is the precise identity the vendor accepts, so a
 * lookup that has one never consults the name+domain cache: with a common name
 * (Sway, Blue, Tiger) a cached row for the same name at that domain can belong
 * to a namesake at a different company. It is not stored under the domain key
 * for the same reason.
 */
export async function lookupEmailCached(
  input: EmailFinderInput,
): Promise<EmailLookup> {
  const fullName = input.fullName;
  const domain = input.domain ?? null;
  const hasHandle =
    input.linkedinHandle != null && input.linkedinHandle !== "";
  const cacheable = fullName !== null && domain !== null && !hasHandle;
  const provider = emailFinderProvider();

  if (cacheable) {
    const cached = await findFoundEmail(fullName, domain, provider.name);
    if (cached !== null) return rawFromRow(cached);
  }

  const result: EmailFinderResult = await provider.find(input);

  if (cacheable) {
    try {
      await insertFoundEmail({
        full_name: fullName,
        domain,
        email: result.email,
        hunter_status: result.status,
        provider: provider.name,
      });
    } catch {
      // The lookup still succeeded; a cache write is not worth failing it.
    }
  }

  return result;
}

/**
 * Finder search: cache hit spends no credit; a miss calls the provider and
 * stores the answer (including hidden statuses) so it is never re-purchased.
 */
export async function searchFinder(input: {
  full_name: string;
  domain: string;
}): Promise<{ lookup: FinderLookup; cached: boolean }> {
  const provider = emailFinderProvider();

  const existing = await findFoundEmail(
    input.full_name,
    input.domain,
    provider.name,
  );
  if (existing !== null) {
    return { lookup: toFinderLookup(existing), cached: true };
  }

  const result = await provider.find({
    fullName: input.full_name,
    domain: input.domain,
  });

  try {
    const row = await insertFoundEmail({
      full_name: input.full_name,
      domain: input.domain,
      email: result.email,
      hunter_status: result.status,
      provider: provider.name,
    });
    return { lookup: toFinderLookup(row), cached: false };
  } catch (error) {
    // The paid lookup succeeded; a failed cache write must not lose it. The
    // result is returned unsaved, with Add and Bio unavailable until a search
    // succeeds in storing it.
    console.error(
      "insertFoundEmail failed:",
      error instanceof Error ? error.message : "unknown_error",
    );
    const visible =
      isDisplayableStatus(result.status) && result.email !== null;
    return {
      lookup: {
        id: "",
        full_name: input.full_name,
        domain: input.domain,
        email: visible ? result.email : null,
        status: visible ? toDisplayStatus(result.status) : null,
        bio: null,
        bio_sources: [],
        hidden: !visible,
        looked_up_at: new Date().toISOString(),
        persisted: false,
      },
      cached: false,
    };
  }
}

/**
 * Returns the cached bio, or generates one from a single Tavily search and a
 * single DeepSeek call. Every failure degrades to `{ bio: null }`; only a
 * missing row is an error. Failures are not cached, so a later view can retry.
 */
export async function generateFinderBio(
  id: string,
): Promise<{ bio: string | null; sources: string[] }> {
  const row = await getFoundEmail(id);
  if (row === null) throw new DataError("lookup_not_found");

  const visible =
    isDisplayableStatus(row.hunter_status) && row.email !== null;

  if (!visible) return { bio: null, sources: [] };
  if (row.bio !== null && row.bio.trim() !== "") {
    return {
      bio: row.bio,
      sources: Array.isArray(row.bio_sources) ? row.bio_sources : [],
    };
  }

  if (!isTavilyConfigured() || !isDeepseekConfigured()) {
    return { bio: null, sources: [] };
  }

  let results;
  try {
    const response = await searchTavily({
      query: bioSearchQuery(row.full_name, row.domain),
      maxResults: 5,
    });
    results = trimResults(response.results);
  } catch {
    return { bio: null, sources: [] };
  }

  if (results.length === 0) return { bio: null, sources: [] };

  let text: string;
  try {
    text = await generatePlainText({
      instructions: BIO_INSTRUCTIONS,
      prompt: buildBioPrompt({
        fullName: row.full_name,
        company: null,
        domain: row.domain,
        results,
      }),
    });
  } catch {
    return { bio: null, sources: [] };
  }

  const bio = await fitBio(text, resultsCorpus(results));
  if (bio === null) return { bio: null, sources: [] };

  const sources = sourcesFromResults(results);
  try {
    await saveFoundEmailBio(id, bio, sources);
  } catch (error) {
    // The bio was generated and paid for; a cache write must not discard it.
    console.error(
      "saveFoundEmailBio failed:",
      error instanceof Error ? error.message : "unknown_error",
    );
  }

  return { bio, sources };
}

/** Creates the lead from a displayed lookup. Nothing else is written. */
export async function addFinderLookupToLead(
  id: string,
  listIds: string[],
): Promise<LeadRow> {
  const row = await getFoundEmail(id);
  if (row === null) throw new DataError("lookup_not_found");

  if (row.email === null || !isDisplayableStatus(row.hunter_status)) {
    throw new DataError("no_verified_email");
  }

  // The finder only knows the domain; the site itself knows the company name.
  // When the site cannot be read, the lead's company stays empty rather than
  // repeating the domain there.
  const company = await fetchCompanyName(row.domain);

  const lead = await createLead({
    full_name: row.full_name,
    email: row.email,
    linkedin_url: null,
    company,
    job_title: null,
    location: null,
    priority: null,
    list_ids: listIds,
  });

  // Carry the Finder's cached bio onto the lead so its profile card shows it.
  // The lead already exists, so a cache write must never fail the add.
  if (row.bio !== null && row.bio.trim() !== "") {
    const sources = Array.isArray(row.bio_sources)
      ? row.bio_sources.filter(
          (value): value is string => typeof value === "string",
        )
      : [];
    try {
      await saveLeadBio(lead.id, row.bio, sources);
    } catch {
      // The bio is optional; the lead was created either way.
    }
  }

  return lead;
}
