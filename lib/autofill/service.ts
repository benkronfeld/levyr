import "server-only";

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { companyUpdateSchema } from "@/lib/companies/schema";
import {
  companyLinkedInUrl,
  findCompanySize,
  searchLinkedInCompany,
} from "@/lib/companies/size";
import type { CompanyRow } from "@/lib/companies/types";
import { withRequestDeadline } from "@/lib/finder/deadline";
import { lookupEmailCached } from "@/lib/finder/service";
import { normalizeCompanyName } from "@/lib/profile/match";
import { isDisplayableStatus } from "@/lib/finder/types";
import {
  groundLeadExtraction,
  type GroundedLeadExtraction,
} from "@/lib/import/extract";
import { findEmployerEmail } from "@/lib/leads/employer-email";
import { findLinkedInProfileLocation } from "@/lib/leads/location-service";
import { leadUpdateSchema } from "@/lib/leads/schema";
import type { LeadRow } from "@/lib/leads/types";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import {
  resultsCorpus,
  trimResults,
  type TavilyResult,
} from "@/lib/providers/tavily-format";
import {
  addCompanyTag,
  getCompany,
  updateCompany,
} from "@/lib/supabase/companies";
import { getLead, updateLead } from "@/lib/supabase/leads";
import { DataError } from "@/lib/supabase/pg-errors";
import { listTags } from "@/lib/supabase/tags";
import type { Tag } from "@/lib/tags/types";
import { withUsageFeature } from "@/lib/usage/context";

import { priorityFromJobTitle } from "./priority";
import {
  buildCompanyAutofillPrompt,
  buildLeadAutofillPrompt,
  cleanAutoText,
  companyAutofillQuery,
  groundCompanyDomain,
  groundLinkedInUrl,
  groundLocation,
  groundSize,
  groundTags,
  groundWebsite,
  leadAutofillQuery,
  missingCompanyFields,
  missingLeadFields,
  COMPANY_AUTOFILL_INSTRUCTIONS,
  LEAD_AUTOFILL_INSTRUCTIONS,
} from "./prompts";
import {
  companyAutofillExtractionSchema,
  leadAutofillExtractionSchema,
  type CompanyAutofillExtraction,
  type LeadAutofillExtraction,
} from "./schema";
import type {
  AutofillRowResult,
  CompanyAutofillField,
  LeadAutofillField,
} from "./types";

/** The AI providers are not configured; the action is unavailable (503). */
export class AutofillUnavailableError extends Error {
  constructor(message = "Autofill is not configured") {
    super(message);
    this.name = "AutofillUnavailableError";
  }
}

/** Fields filled by a provider; priority is a local rule. */
function paidLeadFields(lead: LeadRow): LeadAutofillField[] {
  return missingLeadFields(lead).filter((field) => field !== "priority");
}

/** One search per row; enough breadth without a large prompt. */
const SEARCH_RESULTS = 6;

/** Rows in flight at once; each row is one search and one model call. */
const ROW_CONCURRENCY = 3;

type LeadPatch = {
  job_title?: string;
  company?: string;
  location?: string;
  email?: string;
  linkedin_url?: string;
  priority?: string;
};

type CompanyPatch = {
  website?: string;
  location?: string;
  industry?: string;
  size?: string;
  linkedin_url?: string;
};

function emptyResult(id: string): AutofillRowResult {
  return { id, values: {}, not_found: [] };
}

/** A provider error's short kind (e.g. "rate_limited") for the server log. */
function providerFailureLabel(error: unknown): string {
  if (error instanceof Error) {
    const kind = (error as { kind?: unknown }).kind;
    if (typeof kind === "string" && kind !== "") return kind;
    return error.name;
  }
  return "unknown_error";
}

/**
 * Logs only a reason, a provider kind, and field names. Names, email
 * addresses, URLs, and search text never reach the logs.
 */
function logFailure(
  reason: string,
  fields: readonly string[],
  error?: unknown,
): void {
  const provider =
    error === undefined ? "" : ` (${providerFailureLabel(error)})`;
  const fieldList = fields.length === 0 ? "" : ` fields: ${fields.join(",")}`;
  console.error(`autofill ${reason}${provider}${fieldList}`);
}

function isDuplicateEmail(error: unknown): boolean {
  return error instanceof DataError && error.code === "duplicate_email";
}

function ensureAutofillConfigured(): void {
  if (!isTavilyConfigured() || !isDeepseekConfigured()) {
    throw new AutofillUnavailableError();
  }
}

/** Runs `fn` over `items` with at most `limit` in flight. */
async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return results;
}

/** Validates one accepted lead value through the same schema as a manual edit. */
function canonicalLeadValue(
  field: LeadAutofillField,
  value: string | null,
): string | null {
  if (value === null) return null;

  const parsed = leadUpdateSchema.safeParse({ [field]: value });
  if (!parsed.success) return null;

  if (field === "email") return parsed.data.email ?? null;
  if (field === "linkedin_url") return parsed.data.linkedin_url ?? null;
  if (field === "company") return parsed.data.company ?? null;
  if (field === "location") return parsed.data.location ?? null;
  return parsed.data.job_title ?? null;
}

/** Validates one accepted company value through the same schema as a manual edit. */
function canonicalCompanyValue(
  field: CompanyAutofillField,
  value: string | null,
): string | null {
  if (value === null) return null;

  const parsed = companyUpdateSchema.safeParse({ [field]: value });
  if (!parsed.success) return null;

  if (field === "website") return parsed.data.website ?? null;
  if (field === "location") return parsed.data.location ?? null;
  if (field === "linkedin_url") return parsed.data.linkedin_url ?? null;
  return parsed.data.size ?? null;
}

/**
 * The finder's email, asked by the contact's LinkedIn profile or by name and
 * domain, with what it states about their role. A hidden status, a missing
 * address, or a provider failure is simply not found; no email pattern is ever
 * invented.
 */
async function resolveLeadEmail(
  lead: LeadRow,
  accepted: LeadPatch,
  domain: string | null,
): Promise<{ email: string | null; stated: LeadPatch }> {
  const nothing = { email: null, stated: {} };
  const company = accepted.company ?? lead.company;
  const profile = accepted.linkedin_url ?? lead.linkedin_url;

  try {
    let lookup = null;
    let person = null;
    if (profile !== null) {
      ({ lookup, profile: person } = await findEmployerEmail({
        fullName: lead.full_name,
        company,
        linkedinUrl: profile,
        knownDomain: domain,
      }));
    } else if (domain !== null) {
      lookup = await lookupEmailCached({
        fullName: lead.full_name,
        domain,
        company,
      });
      person = lookup;
    }

    const stated: LeadPatch = {};
    // A title at another employer would sit beside the company on the record.
    const moved =
      !!lead.company &&
      !!person?.company &&
      normalizeCompanyName(lead.company) !==
        normalizeCompanyName(person.company);
    const facts = [
      ["company", person?.company],
      ["job_title", moved ? null : person?.position],
      ["location", person?.location],
      ["linkedin_url", person?.linkedinUrl],
    ] as const;
    for (const [field, fact] of facts) {
      const value = canonicalLeadValue(field, fact ?? null);
      if (value !== null) stated[field] = value;
    }

    const email =
      lookup !== null &&
      isDisplayableStatus(lookup.status) &&
      lookup.email !== null
        ? canonicalLeadValue("email", lookup.email)
        : null;
    return { email, stated };
  } catch (error) {
    logFailure("email_lookup_failed", ["email"], error);
    return nothing;
  }
}

interface LeadSaveOutcome {
  saved: Record<string, string>;
  notSaved: LeadAutofillField[];
}

/**
 * Saves the patch in one update. A duplicate email retries once without it so
 * the other fields still land; any other failure leaves the fields unsaved and
 * never fails the batch.
 */
async function saveLeadPatch(
  id: string,
  patch: LeadPatch,
): Promise<LeadSaveOutcome> {
  const fields = Object.keys(patch) as LeadAutofillField[];

  try {
    const saved = await updateLead(
      id,
      patch as Parameters<typeof updateLead>[1],
    );
    if (saved === null) return { saved: {}, notSaved: fields };
    return { saved: { ...patch }, notSaved: [] };
  } catch (error) {
    if (isDuplicateEmail(error) && patch.email !== undefined) {
      const rest: LeadPatch = { ...patch };
      delete rest.email;
      const restFields = Object.keys(rest) as LeadAutofillField[];

      if (restFields.length === 0) {
        return { saved: {}, notSaved: ["email"] };
      }

      try {
        const saved = await updateLead(
          id,
          rest as Parameters<typeof updateLead>[1],
        );
        if (saved === null) return { saved: {}, notSaved: fields };
        return { saved: { ...rest }, notSaved: ["email"] };
      } catch (retryError) {
        logFailure("save_failed", restFields, retryError);
        return { saved: {}, notSaved: fields };
      }
    }

    logFailure("save_failed", fields, error);
    return { saved: {}, notSaved: fields };
  }
}

/** Fills one lead's missing fields; every failure degrades to not_found. */
async function autofillLeadRow(lead: LeadRow): Promise<AutofillRowResult> {
  const missing = missingLeadFields(lead);
  if (missing.length === 0) return emptyResult(lead.id);

  const aiFields = missing.filter(
    (field) => field !== "email" && field !== "priority",
  );
  const notFound = new Set<LeadAutofillField>(missing);
  const accepted: LeadPatch = {};

  // The lead's own LinkedIn profile is the primary source for its location.
  const locationMissing = missing.includes("location");
  const linkedinLocation = locationMissing
    ? await findLinkedInProfileLocation(lead.linkedin_url)
    : null;

  // The general search fills every other field and doubles as the location
  // backup. When location is the only missing field and LinkedIn supplied it,
  // the search would add nothing.
  const needsGeneralSearch =
    missing.some((field) => field !== "location" && field !== "priority") ||
    (locationMissing && linkedinLocation === null);

  let results: TavilyResult[] = [];
  let corpus = "";
  if (needsGeneralSearch) {
    try {
      const response = await searchTavily({
        query: leadAutofillQuery(lead),
        maxResults: SEARCH_RESULTS,
      });
      results = trimResults(response.results);
      corpus = resultsCorpus(results);
    } catch (error) {
      logFailure("search_failed", aiFields, error);
    }
  }

  let extraction: LeadAutofillExtraction | null = null;
  if (results.length > 0) {
    try {
      extraction = await generateJson({
        schema: leadAutofillExtractionSchema,
        instructions: LEAD_AUTOFILL_INSTRUCTIONS,
        prompt: buildLeadAutofillPrompt({
          fullName: lead.full_name,
          company: lead.company,
          results,
        }),
      });
    } catch (error) {
      logFailure("model_failed", aiFields, error);
    }
  }

  let companyDomain: string | null = null;

  if (extraction !== null) {
    // An over-length value is rejected here rather than truncated by the
    // grounding filter, so it never passes the field's length validation.
    const grounded: GroundedLeadExtraction = groundLeadExtraction(
      {
        full_name: null,
        company: cleanAutoText(extraction.company, 200),
        job_title: cleanAutoText(extraction.job_title, 200),
        company_domain: null,
      },
      results,
    );

    if (missing.includes("company")) {
      const value = canonicalLeadValue("company", grounded.company);
      if (value !== null) accepted.company = value;
    }

    if (missing.includes("job_title")) {
      const value = canonicalLeadValue("job_title", grounded.job_title);
      if (value !== null) accepted.job_title = value;
    }

    // Every employer name in play (the accepted one, the lead's own, and the
    // model's grounded pick) may supply the same-result evidence. Common
    // company names (Sway, Blue, Tiger) are shared by many companies, so the
    // profile URL and domain must be tied to this person in one result.
    const companies = [accepted.company, lead.company, grounded.company];

    if (missing.includes("linkedin_url")) {
      const value = canonicalLeadValue(
        "linkedin_url",
        groundLinkedInUrl(extraction.linkedin_url, results, {
          fullName: lead.full_name,
          companies,
        }),
      );
      if (value !== null) accepted.linkedin_url = value;
    }

    companyDomain = groundCompanyDomain(extraction.company_domain, results, {
      fullName: lead.full_name,
      companies,
    });
  }

  if (locationMissing) {
    // LinkedIn wins when it states a location; otherwise the grounded general
    // search result is the backup.
    const generalLocation =
      extraction === null
        ? null
        : groundLocation(cleanAutoText(extraction.location, 200), corpus);
    const value = canonicalLeadValue(
      "location",
      linkedinLocation ?? generalLocation,
    );
    if (value !== null) accepted.location = value;
  }

  if (missing.includes("email")) {
    const { email, stated } = await resolveLeadEmail(
      lead,
      accepted,
      companyDomain,
    );
    if (email !== null) accepted.email = email;
    // The finder's record of a missing field wins over the web's.
    for (const field of Object.keys(stated) as (keyof LeadPatch)[]) {
      if (missing.includes(field)) accepted[field] = stated[field] as never;
    }
  }

  if (missing.includes("priority")) {
    const priority = priorityFromJobTitle(accepted.job_title ?? lead.job_title);
    if (priority !== null) accepted.priority = priority;
  }

  // Accepted fields are no longer "not found"; a failed save adds them back.
  for (const field of Object.keys(accepted) as LeadAutofillField[]) {
    notFound.delete(field);
  }

  let values: Record<string, string> = {};
  if (Object.keys(accepted).length > 0) {
    const outcome = await saveLeadPatch(lead.id, accepted);
    values = outcome.saved;
    for (const field of outcome.notSaved) notFound.add(field);
  }

  return {
    id: lead.id,
    values,
    // Priority is derived, not looked up, so it is never "Not found".
    not_found: missing.filter(
      (field) => field !== "priority" && notFound.has(field),
    ),
  };
}

/** Fills one company's missing fields; every failure degrades to not_found. */
async function autofillCompanyRow(
  company: CompanyRow,
  tags: readonly Tag[],
): Promise<AutofillRowResult> {
  // With no tags of the owner's to choose from, there is nothing to pick.
  const missing = missingCompanyFields(company).filter(
    (field) => field !== "tags" || tags.length > 0,
  );
  if (missing.length === 0) return emptyResult(company.id);

  const notFound = new Set<CompanyAutofillField>(missing);
  const accepted: CompanyPatch = {};

  let results: TavilyResult[] = [];
  let corpus = "";
  try {
    const response = await searchTavily({
      query: companyAutofillQuery(company),
      maxResults: SEARCH_RESULTS,
    });
    results = trimResults(response.results);
    corpus = resultsCorpus(results);
  } catch (error) {
    logFailure("search_failed", missing, error);
  }

  let extraction: CompanyAutofillExtraction | null = null;
  if (results.length > 0) {
    try {
      extraction = await generateJson({
        schema: companyAutofillExtractionSchema,
        instructions: COMPANY_AUTOFILL_INSTRUCTIONS,
        prompt: buildCompanyAutofillPrompt({
          companyName: company.name,
          website: company.website,
          location: company.location,
          results,
          existingTags: missing.includes("tags")
            ? tags.map((tag) => tag.name)
            : [],
        }),
      });
    } catch (error) {
      logFailure("model_failed", missing, error);
    }
  }

  if (extraction !== null) {
    // The location is grounded first: it is the fact that tells one company
    // called "Sway" apart from another, so the website must agree with it.
    const groundedLocation =
      missing.includes("location")
        ? groundLocation(cleanAutoText(extraction.location, 200), corpus)
        : null;

    if (missing.includes("website")) {
      const value = canonicalCompanyValue(
        "website",
        groundWebsite(extraction.website, results, company.name, {
          locations: [company.location, groundedLocation],
        }),
      );
      if (value !== null) accepted.website = value;
    }

    if (missing.includes("location")) {
      const value = canonicalCompanyValue("location", groundedLocation);
      if (value !== null) accepted.location = value;
    }

    if (missing.includes("industry")) {
      const value = cleanAutoText(extraction.industry ?? null, 100);
      if (value !== null) accepted.industry = value;
    }
  }

  // One linkedin.com search serves both the company's page address and its
  // size, which the page states far more often than a general search does, so
  // it is asked even when that search found nothing.
  const site = company.website ?? accepted.website ?? null;
  const linkedin =
    missing.includes("size") || missing.includes("linkedin_url")
      ? await searchLinkedInCompany(company.name, site)
      : [];

  if (missing.includes("linkedin_url")) {
    const value = canonicalCompanyValue(
      "linkedin_url",
      companyLinkedInUrl([...linkedin, ...results], company.name, site),
    );
    if (value !== null) accepted.linkedin_url = value;
  }

  if (missing.includes("size")) {
    const value = canonicalCompanyValue(
      "size",
      await findCompanySize({
        name: company.name,
        website: site,
        linkedin,
        webSize:
          extraction === null ? null : groundSize(extraction.size, corpus),
      }),
    );
    if (value !== null) accepted.size = value;
  }

  const pickedTags = missing.includes("tags")
    ? groundTags(extraction?.tags ?? null, tags, results, company.name)
    : [];

  for (const field of Object.keys(accepted) as CompanyAutofillField[]) {
    notFound.delete(field);
  }

  let values: Record<string, string> = {};
  if (Object.keys(accepted).length > 0) {
    try {
      const saved = await updateCompany(
        company.id,
        accepted as Parameters<typeof updateCompany>[1],
      );
      if (saved !== null) {
        values = { ...accepted };
      } else {
        for (const field of Object.keys(accepted) as CompanyAutofillField[]) {
          notFound.add(field);
        }
      }
    } catch (error) {
      logFailure(
        "save_failed",
        Object.keys(accepted) as CompanyAutofillField[],
        error,
      );
      for (const field of Object.keys(accepted) as CompanyAutofillField[]) {
        notFound.add(field);
      }
    }
  }

  const addedTags: string[] = [];
  for (const tag of pickedTags) {
    try {
      await addCompanyTag(company.id, tag.id);
      addedTags.push(tag.name);
    } catch (error) {
      logFailure("save_failed", ["tags"], error);
    }
  }
  if (addedTags.length > 0) {
    values.tags = addedTags.join(", ");
    notFound.delete("tags");
  }

  return {
    id: company.id,
    values,
    not_found: missing.filter((field) => notFound.has(field)),
  };
}

/**
 * Fills only the empty fields of the given leads. Rows are loaded first so an
 * unconfigured provider fails the request before any paid call; each row then
 * degrades independently.
 */
export async function autofillLeads(
  ids: readonly string[],
): Promise<AutofillRowResult[]> {
  return withRequestDeadline(() =>
    withUsageFeature("autofill", () => fillLeads(ids)),
  );
}

async function fillLeads(
  ids: readonly string[],
): Promise<AutofillRowResult[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];

  const rows = await Promise.all(
    unique.map(async (id) => ({ id, lead: await getLead(id) })),
  );

  if (rows.some(({ lead }) => lead !== null && paidLeadFields(lead).length > 0)) {
    ensureAutofillConfigured();
  }

  return mapWithConcurrency(rows, ROW_CONCURRENCY, async ({ id, lead }) =>
    lead === null ? emptyResult(id) : autofillLeadRow(lead),
  );
}

/**
 * Fills only the empty fields of the given companies. The company pipeline has
 * no finder step, and each row degrades independently.
 */
export async function autofillCompanies(
  ids: readonly string[],
): Promise<AutofillRowResult[]> {
  return withUsageFeature("autofill", () => fillCompanies(ids));
}

async function fillCompanies(
  ids: readonly string[],
): Promise<AutofillRowResult[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];

  const rows = await Promise.all(
    unique.map(async (id) => ({ id, company: await getCompany(id) })),
  );

  const untagged = rows.some(
    ({ company }) => company !== null && company.tags.length === 0,
  );
  const tags = untagged ? await listTags() : [];

  if (
    rows.some(
      ({ company }) =>
        company !== null &&
        missingCompanyFields(company).some(
          (field) => field !== "tags" || tags.length > 0,
        ),
    )
  ) {
    ensureAutofillConfigured();
  }

  return mapWithConcurrency(rows, ROW_CONCURRENCY, async ({ id, company }) =>
    company === null ? emptyResult(id) : autofillCompanyRow(company, tags),
  );
}
