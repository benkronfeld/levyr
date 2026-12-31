import "server-only";

import { generateJson, isAiConfigured } from "@/lib/ai/engine";
import { fetchCompanyName } from "@/lib/companies/site-name-service";
import { withRequestDeadline } from "@/lib/finder/deadline";
import {
  hasDisplayableEmail,
  lookupEmailCached,
  type EmailLookup,
} from "@/lib/finder/service";
import { findCompanyData } from "@/lib/finder/wondev-company";
import {
  buildLeadExtractionPrompt,
  groundLeadExtraction,
  leadExtractionSchema,
  LEAD_EXTRACTION_INSTRUCTIONS,
  normalizeForMatch,
} from "@/lib/import/extract";
import { findLinkedInProfileUrl } from "@/lib/import/linkedin-page";
import {
  extractLeadFromSnippet,
  findExactLinkedInResult,
  linkedInPath,
} from "@/lib/import/profile";
import {
  ImportEmptyError,
  importLeadFromLinkedIn,
} from "@/lib/import/service";
import {
  buildLeadAutofillPrompt,
  cleanAutoText,
  groundLinkedInUrl,
  groundLocation,
  LEAD_AUTOFILL_INSTRUCTIONS,
} from "@/lib/autofill/prompts";
import { leadAutofillExtractionSchema } from "@/lib/autofill/schema";
import { completeLocation } from "@/lib/location/complete";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import {
  resultsCorpus,
  trimResults,
  type TavilyResult,
} from "@/lib/providers/tavily-format";
import { employerDomain } from "@/lib/bio/service";
import {
  domainCompanyName,
  isSameEmployer,
} from "@/lib/companies/domain-company";
import { websiteMatchesName } from "@/lib/companies/official-site";
import {
  claimSave,
  findTimeLeft,
  keepAlive,
  stopIfCancelled,
  withinFindLimit,
} from "@/lib/progress/limit";
import { reportProgress } from "@/lib/progress/report";
import { CONTACT_STAGES } from "@/lib/progress/stages";
import { prepareCompany } from "@/lib/companies/ensure";
import { createLead } from "@/lib/supabase/leads";
import { withUsageFeature } from "@/lib/usage/context";
import type { LeadPriority, LeadRow } from "@/lib/leads/types";
import { leadCreateSchema } from "@/lib/leads/schema";
import type { ResolvedIdentifier } from "./auto-create";
import { findEmployerEmail } from "./employer-email";
import { draftBio, withBio } from "./person-bio";
import { fillRole } from "./role";
import { workEmail } from "./work-email";

/** One search per add; enough breadth for the prompt without a large payload. */
const SEARCH_RESULTS = 6;

interface LeadFields {
  full_name: string;
  email: string | null;
  linkedin_url: string | null;
  company: string | null;
  job_title: string | null;
  location: string | null;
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
 * Logs only an operation and a provider kind. Names, email addresses, URLs, and
 * search text never reach the logs.
 */
function logFailure(operation: string, error: unknown): void {
  console.error(`add lead ${operation} failed: ${providerFailureLabel(error)}`);
}

function clean(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = value.trim();
  return text === "" ? null : text;
}

/** The company name a domain's own site declares, or null. Never throws. */
async function siteCompanyName(domain: string): Promise<string | null> {
  try {
    return clean(await fetchCompanyName(domain));
  } catch (error) {
    logFailure("site name", error);
    return null;
  }
}

/** One Tavily search; an unconfigured or failing provider yields no results. */
async function search(
  query: string,
  maxResults = SEARCH_RESULTS,
): Promise<TavilyResult[]> {
  if (!isTavilyConfigured()) return [];

  try {
    const response = await searchTavily({ query, maxResults });
    return trimResults(response.results, { limit: maxResults });
  } catch (error) {
    logFailure("search", error);
    return [];
  }
}

/** `email: false` skips the paid finder, for an address already known. */
export interface ResearchOptions {
  email?: boolean;
  /** A profile the user gave beside the domain; never swapped for another. */
  profileUrl?: string;
}

/**
 * The finder's answer for this person: their verified email and, when it states
 * them, their role. Every provider failure is simply no answer.
 */
async function askFinder(input: {
  fullName: string;
  domain: string | null;
  company: string | null;
}): Promise<EmailLookup | null> {
  try {
    return await lookupEmailCached({
      fullName: input.fullName,
      domain: input.domain,
      company: input.company,
      linkedinHandle: null,
    });
  } catch (error) {
    logFailure("email lookup", error);
    return null;
  }
}

/** A hidden status is no email, and an address is never inferred. */
function shownEmail(lookup: EmailLookup | null): string | null {
  return lookup !== null && hasDisplayableEmail(lookup)
    ? clean(lookup.email)
    : null;
}

/**
 * Recovery for a pasted profile the exact-page search cannot locate. LinkedIn
 * does not index every profile page by its slug, so one general search looks
 * for the exact URL that was pasted; when it is found, its public snippet and a
 * grounded model read fill the same fields. The finder may still resolve the
 * address from the handle even when the page is not indexed. Returns null when
 * neither the page nor an address exists, so the caller can keep the original
 * "no public details" error instead of saving a record with only a name.
 */
async function fieldsFromLinkedInSearch(
  url: string,
  fallbackName: string,
  options: ResearchOptions,
): Promise<LeadFields | null> {
  const path = linkedInPath(url);
  if (path.kind !== "profile" || path.slug === null) return null;

  const results = await search(`"${fallbackName}" linkedin profile`, 10);
  const page = findExactLinkedInResult(results, "profile", path.slug);

  let fullName = fallbackName;
  let company: string | null = null;
  let jobTitle: string | null = null;
  let location: string | null = null;
  let companyDomain: string | null = null;

  if (page !== null) {
    const snippet = extractLeadFromSnippet(page);

    let ai: ReturnType<typeof groundLeadExtraction> | null = null;
    if (isAiConfigured()) {
      try {
        const extracted = await generateJson({
          schema: leadExtractionSchema,
          instructions: LEAD_EXTRACTION_INSTRUCTIONS,
          prompt: buildLeadExtractionPrompt(url, [page]),
        });
        ai = groundLeadExtraction(extracted, [page]);
      } catch (error) {
        logFailure("LinkedIn recovery extraction", error);
      }
    }

    fullName = clean(ai?.full_name) ?? clean(snippet.full_name) ?? fallbackName;
    company = clean(ai?.company) ?? clean(snippet.company);
    jobTitle = clean(ai?.job_title) ?? clean(snippet.job_title);
    location = clean(ai?.location) ?? clean(snippet.location);
    companyDomain = clean(ai?.company_domain);

    // A sparse title can make the employer look like a role title.
    if (
      company !== null &&
      jobTitle !== null &&
      normalizeForMatch(company) === normalizeForMatch(jobTitle)
    ) {
      jobTitle = null;
    }
  }

  // No profile page in search: the rest of the web often says who this is.
  if (page === null && isAiConfigured()) {
    const about = await search(`"${fallbackName}" ${path.slug}`, 8);
    if (about.length > 0) {
      try {
        const extraction = await generateJson({
          schema: leadAutofillExtractionSchema,
          instructions: LEAD_AUTOFILL_INSTRUCTIONS,
          prompt: buildLeadAutofillPrompt({
            fullName: fallbackName,
            company: null,
            results: about,
          }),
        });
        const grounded = groundLeadExtraction(
          {
            full_name: null,
            company: cleanAutoText(extraction.company, 200),
            job_title: cleanAutoText(extraction.job_title, 200),
            location: cleanAutoText(extraction.location, 200),
            company_domain: null,
          },
          about,
        );
        company = grounded.company;
        jobTitle = grounded.job_title;
        location = grounded.location;
      } catch (error) {
        logFailure("profile-less extraction", error);
      }
    }
  }

  let email: string | null = null;
  if (options.email !== false) {
    const { lookup, profile } = await findEmployerEmail({
      fullName,
      company,
      linkedinUrl: url,
      knownDomain: companyDomain,
      job_title: jobTitle,
      location,
    });
    if (lookup !== null && hasDisplayableEmail(lookup)) {
      email = clean(lookup.email);
    }
    company = clean(profile?.company) ?? company;
    jobTitle = clean(profile?.position) ?? jobTitle;
    location = clean(profile?.location) ?? location;
  }

  if (
    page === null &&
    email === null &&
    company === null &&
    jobTitle === null
  ) {
    return null;
  }

  // A sign-in-gated profile snippet can name the employer but no role. Once the
  // employer is known, one general search fills a missing title or city with
  // the same grounding rules; the pasted URL is still the identity.
  if (company !== null && (jobTitle === null || location === null)) {
    const general = await search(`"${fullName}" ${company}`);
    if (general.length > 0 && isAiConfigured()) {
      try {
        const extraction = await generateJson({
          schema: leadAutofillExtractionSchema,
          instructions: LEAD_AUTOFILL_INSTRUCTIONS,
          prompt: buildLeadAutofillPrompt({
            fullName,
            company,
            results: general,
          }),
        });
        const grounded = groundLeadExtraction(
          {
            full_name: null,
            company: cleanAutoText(extraction.company, 200),
            job_title: cleanAutoText(extraction.job_title, 200),
            location: cleanAutoText(extraction.location, 200),
            company_domain: null,
          },
          general,
        );
        jobTitle = jobTitle ?? grounded.job_title;
        location = location ?? grounded.location;
      } catch (error) {
        logFailure("LinkedIn recovery fill", error);
      }
    }
  }

  if (location === null) {
    location = await locationFromSearch({
      fullName,
      company,
      domain: companyDomain ?? "",
    });
  }

  return {
    full_name: fullName,
    email,
    linkedin_url: url,
    company,
    job_title: jobTitle,
    location,
  };
}

/**
 * A LinkedIn profile URL is the most precise identity, so it is imported
 * directly: the exact profile page supplies name, employer, title, and
 * location, and the finder resolves the address by handle. When LinkedIn does
 * not index the page by slug, a general search for the pasted URL and the
 * finder's handle lookup recover what they can.
 */
export async function fieldsFromLinkedIn(
  url: string,
  fallbackName: string,
  options: ResearchOptions = {},
): Promise<LeadFields> {
  try {
    const imported = await importLeadFromLinkedIn(url, fallbackName, options);

    return {
      full_name: clean(imported.full_name) ?? fallbackName,
      email: clean(imported.email),
      linkedin_url: imported.linkedin_url,
      company: clean(imported.company),
      job_title: clean(imported.job_title),
      location: clean(imported.location),
    };
  } catch (error) {
    if (!(error instanceof ImportEmptyError)) throw error;

    const recovered = await fieldsFromLinkedInSearch(
      url,
      fallbackName,
      options,
    );
    if (recovered !== null) return recovered;
    throw error;
  }
}

/**
 * One location-focused search, used only when the profile and the first search
 * stated no location. Results that profile people often name their city only
 * on a "location" or "based in" page, so the broader query recovers it while
 * the same grounding rule still requires the words to appear.
 */
async function locationFromSearch(input: {
  fullName: string;
  company: string | null;
  domain: string;
}): Promise<string | null> {
  if (!isTavilyConfigured() || !isAiConfigured()) return null;

  const context = input.company?.trim() || input.domain.trim() || "linkedin";
  const results = await search(`"${input.fullName}" ${context} location`);
  if (results.length === 0) return null;

  try {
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
      cleanAutoText(extraction.location, 200),
      resultsCorpus(results),
    );
  } catch (error) {
    logFailure("location fallback", error);
    return null;
  }
}

/**
 * A company domain is the identity here. The person's employer, title, location,
 * and LinkedIn profile come from one grounded Tavily search plus a DeepSeek
 * extraction — the same pipeline the bio and table-autofill features use — with
 * the domain's own site supplying the company name. When the search does not
 * surface the person's LinkedIn profile, one LinkedIn-focused search finds it;
 * its exact page then refines the same fields. A location-focused search is the
 * last resort for a missing city. The email comes only from the finder.
 *
 * Every enrichment step is best-effort: a missing key, a provider failure, or an
 * ungrounded answer leaves that field empty rather than guessing, and never
 * fails the add.
 */
export async function fieldsFromDomain(
  fullName: string,
  domain: string,
  options: ResearchOptions = {},
): Promise<LeadFields> {
  // The email matters most and needs only the name and domain, so it is asked
  // for first, while the rest is researched.
  const wantsEmail = options.email !== false;
  const asking = wantsEmail
    ? askFinder({ fullName, domain, company: null })
    : Promise.resolve(null);

  const [siteCompany, results, record] = await Promise.all([
    siteCompanyName(domain),
    search(`"${fullName}" ${domain}`),
    findCompanyData({ domain }),
  ]);

  // A homepage can name a slogan; only a name the domain spells is certain.
  const spelled = (name: string | null) =>
    name !== null && websiteMatchesName(name, domain) ? name : null;
  // The domain names the company, whatever employer the web states.
  const atDomain = (...stated: (string | null | undefined)[]) =>
    domainCompanyName(domain, {
      record: clean(record?.name),
      site: siteCompany,
      stated,
    });
  let company = atDomain();
  let jobTitle: string | null = null;
  let location: string | null = null;
  const given = options.profileUrl ?? null;
  let linkedinUrl = given;
  let resolvedName = fullName;

  if (results.length > 0 && isAiConfigured()) {
    try {
      const extraction = await generateJson({
        schema: leadAutofillExtractionSchema,
        instructions: LEAD_AUTOFILL_INSTRUCTIONS,
        prompt: buildLeadAutofillPrompt({
          fullName,
          company: spelled(siteCompany),
          results,
        }),
      });

      const grounded = groundLeadExtraction(
        {
          full_name: null,
          company: cleanAutoText(extraction.company, 200),
          job_title: cleanAutoText(extraction.job_title, 200),
          location: cleanAutoText(extraction.location, 200),
          company_domain: null,
        },
        results,
      );

      company = atDomain(grounded.company);
      // A title held at another employer is an old one.
      jobTitle = isSameEmployer(domain, company, grounded.company)
        ? grounded.job_title
        : null;
      location = grounded.location;

      // A profile URL is accepted only when the same result ties it to this
      // person and to one of the known employer names, so a namesake's page is
      // never pulled in.
      linkedinUrl ??= groundLinkedInUrl(
        cleanAutoText(extraction.linkedin_url, 500),
        results,
        { fullName, companies: [company, grounded.company] },
      );
    } catch (error) {
      logFailure("extraction", error);
    }
  }

  const person = await asking;
  let email = shownEmail(person);
  // What the finder states about the person and the company wins over the web.
  const stated = () => {
    company = atDomain(company, clean(person?.company));
    jobTitle = clean(person?.position) ?? jobTitle;
    location = clean(person?.location) ?? location;
    linkedinUrl = given ?? clean(person?.linkedinUrl) ?? linkedinUrl;
  };
  stated();

  // The first search often surfaces the profile, but not always. One
  // LinkedIn-only search fills that gap; an unknown employer cannot
  // disambiguate a namesake, so it is only attempted when the company is known.
  // A numbered address is often a namesake's, so a plainer one is looked for.
  if (
    given === null &&
    !person?.linkedinUrl &&
    (linkedinUrl === null || /\d/.test(linkedinUrl)) &&
    company !== null
  ) {
    linkedinUrl =
      (await findLinkedInProfileUrl({ fullName, company, domain })) ??
      linkedinUrl;
  }

  // The profile's own page is the best source for title and location when we
  // found one. Its import also resolves a still-missing email; a failed or
  // empty refinement keeps the grounded general-search fields.
  const complete = email !== null && jobTitle !== null && location !== null;
  if (linkedinUrl !== null && !complete) {
    try {
      const refined = await importLeadFromLinkedIn(
        linkedinUrl,
        fullName,
        { ...options, email: wantsEmail && email === null },
      );
      resolvedName = clean(refined.full_name) ?? resolvedName;
      // A page that still names a former employer keeps its old title too.
      if (isSameEmployer(domain, company, clean(refined.company))) {
        jobTitle = clean(refined.job_title) ?? jobTitle;
      }
      location = clean(refined.location) ?? location;
      // Only an address at the domain given: a former employer's is not theirs.
      const found = clean(refined.email);
      if (found?.toLowerCase().endsWith(`@${domain.toLowerCase()}`)) {
        email ??= found;
      }
      stated();
    } catch (error) {
      logFailure("LinkedIn refinement", error);
    }
  }

  if (location === null) {
    location = await locationFromSearch({
      fullName: resolvedName,
      company,
      domain,
    });
  }

  // The profile may spell the name the way the address does.
  if (wantsEmail && email === null && resolvedName !== fullName) {
    email = shownEmail(
      await askFinder({ fullName: resolvedName, domain, company }),
    );
  }

  return {
    full_name: resolvedName,
    email,
    linkedin_url: linkedinUrl,
    company,
    job_title: jobTitle,
    location,
  };
}

/** What was typed besides the name and identifier; never researched over. */
export interface TypedContact {
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  job_title?: string | null;
  location?: string | null;
  priority?: LeadPriority | null;
}

/**
 * Adds one lead from a name and a classified identifier. All blank person
 * fields are enriched before the single create write, so a provider failure can
 * never leave a half-created lead behind. Throws the import and database errors
 * the route already maps to HTTP codes.
 */
export async function addLeadFromIdentifier(input: {
  full_name: string;
  identifier: ResolvedIdentifier;
  /** A LinkedIn profile given with a domain. */
  profileUrl?: string;
  list_ids: string[];
  typed?: TypedContact;
}): Promise<LeadRow> {
  const feature =
    input.identifier.kind === "linkedin" ? "linkedin_import" : "add_lead";
  return withRequestDeadline(() =>
    withUsageFeature(feature, () => enrichAndCreateLead(input)),
  );
}

/** Researches the person, unless every column research fills was typed. */
async function readFields(
  input: Parameters<typeof addLeadFromIdentifier>[0],
  typed: TypedContact,
): Promise<LeadFields> {
  const { full_name, identifier } = input;
  const profile =
    identifier.kind === "linkedin" ? identifier.url : (input.profileUrl ?? null);
  const blank: LeadFields = {
    full_name,
    email: null,
    linkedin_url: profile,
    company: null,
    job_title: null,
    location: null,
  };
  const { email, company, job_title, location } = typed;
  if (profile && email && company && job_title && location) return blank;

  // A typed address needs no paid lookup.
  const options = email ? { email: false } : {};
  if (identifier.kind === "domain") {
    return fieldsFromDomain(full_name, identifier.domain, {
      ...options,
      profileUrl: input.profileUrl,
    });
  }
  try {
    return await fieldsFromLinkedIn(identifier.url, full_name, options);
  } catch (error) {
    // Nothing public, but something was typed: that is still worth saving.
    if (
      error instanceof ImportEmptyError &&
      Object.values(typed).some(Boolean)
    ) {
      return blank;
    }
    throw error;
  }
}

async function enrichAndCreateLead(
  input: Parameters<typeof addLeadFromIdentifier>[0],
): Promise<LeadRow> {
  reportProgress(CONTACT_STAGES.search);
  const typed = input.typed ?? {};
  const read = await readFields(input, typed);
  const known = {
    ...read,
    company: typed.company || read.company,
    job_title: typed.job_title || read.job_title,
    location: typed.location || read.location,
  };
  const found = await fillRole(known.full_name, known.company, known);
  // Formatted only here, on enriched values: grounding has already matched the
  // source's own words, and typed or CSV values never pass through this.
  const fields = {
    ...found,
    email: typed.email || found.email,
    phone: typed.phone ?? null,
    priority: typed.priority ?? null,
    location:
      typed.location ||
      (await completeLocation(found.location, {
        context: found.company,
        unresolved: "blank",
      })),
  };

  // The enriched values run through the same create schema a manual write used,
  // so an odd vendor address or an over-length value becomes null instead of a
  // database surprise. A rejected email is dropped; anything else this schema
  // rejects would be a programming error, not a user error.
  const payload = {
    ...fields,
    list_ids: input.list_ids,
  };

  let parsed = leadCreateSchema.safeParse(payload);
  if (!parsed.success && payload.email !== null) {
    parsed = leadCreateSchema.safeParse({ ...payload, email: null });
  }
  if (!parsed.success) {
    throw new Error("addLeadFromIdentifier produced invalid lead fields");
  }

  const { company, email, job_title, location } = parsed.data;
  const domain =
    input.identifier.kind === "domain" ? input.identifier.domain : null;
  stopIfCancelled();
  // Everything was typed: save and answer now, and write the bio and the
  // company card behind the answer.
  const complete = Boolean(
    (input.identifier.kind === "linkedin" || input.profileUrl) &&
      typed.email &&
      typed.company &&
      typed.job_title &&
      typed.location,
  );
  const bio = draftBio({
    fullName: parsed.data.full_name,
    company,
    domain: domain ?? employerDomain(email),
  });
  if (company && !complete) {
    const person = { email, job_title, location, domain };
    reportProgress(CONTACT_STAGES.company);
    // Leaves a few seconds to save; the company card can fill in afterwards.
    await prepareCompany(
      company,
      person,
      Math.min(180_000, Math.max(0, findTimeLeft() - 8_000)),
    );
    // Neither the identifier nor the profile gave one: look at the company.
    if (!email) {
      stopIfCancelled();
      reportProgress(CONTACT_STAGES.email);
      const fullName = parsed.data.full_name;
      const lookUp = async () =>
        (await workEmail(input.full_name, company, person)) ??
        (fullName === input.full_name
          ? null
          : await workEmail(fullName, company, person));
      // Given up in time to still save the contact without one.
      const address = await withinFindLimit(lookUp(), null);
      const withAddress = leadCreateSchema.safeParse({
        ...parsed.data,
        email: address,
      });
      if (address !== null && withAddress.success) {
        parsed = withAddress;
      }
    }
  }

  reportProgress(CONTACT_STAGES.finish);
  claimSave();
  const lead = await createLead(parsed.data);
  if (complete && company) {
    const card = prepareCompany(
      company,
      { email, job_title, location, domain },
      180_000,
    );
    keepAlive(Promise.allSettled([card, withBio(lead, bio)]));
    return lead;
  }
  return withinFindLimit(withBio(lead, bio), lead);
}
