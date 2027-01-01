import "server-only";

import { generateJson, isAiConfigured } from "@/lib/ai/engine";
import {
  buildLeadAutofillPrompt,
  cleanAutoText,
  groundLinkedInUrl,
  LEAD_AUTOFILL_INSTRUCTIONS,
} from "@/lib/autofill/prompts";
import { leadAutofillExtractionSchema } from "@/lib/autofill/schema";
import {
  buildLeadExtractionPrompt,
  groundLeadExtraction,
  leadExtractionSchema,
  LEAD_EXTRACTION_INSTRUCTIONS,
} from "@/lib/import/extract";
import {
  extractLeadFromSnippet,
  findExactLinkedInResult,
  linkedInPath,
} from "@/lib/import/profile";
import {
  domainCompanyName,
  isSameEmployer,
} from "@/lib/companies/domain-company";
import { findCompanyData } from "@/lib/finder/wondev-company";
import { classifyIdentifier } from "@/lib/leads/auto-create";
import { linkedInCompanyDomain } from "@/lib/leads/employer-domain";
import {
  findLinkedInProfileUrl,
  searchLinkedInProfilePage,
} from "@/lib/import/linkedin-page";
import { findWebLocation } from "@/lib/leads/location-service";
import { fillRole } from "@/lib/leads/role";
import { isDisplayableStatus, type EmailFinderResult } from "@/lib/finder/types";
import { completeLocation } from "@/lib/location/complete";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { trimResults, type TavilyResult } from "@/lib/providers/tavily-format";

import { reserveBudget, takeSearch } from "./budget";
import { demoFindPerson } from "./finder";
import { searchMeter, type SearchMeter } from "./search-meter";
import { trackSpend } from "./spend";

/**
 * Find contact on the public demo: the finder, real web searches and a grounded
 * read of them, within a per-visitor and a shared monthly limit. Nothing is
 * stored or logged but counts.
 */

const DEFAULT_VISITOR_CREDITS = 150;
const DEFAULT_GLOBAL_CREDITS = 750;
/**
 * Held from the visitor's credit while a request runs, then replaced by what it
 * cost. Above what one can cost: a Find contact is a person lookup, about eight
 * searches and the model reads; an email lookup or company build is less.
 */
export const FIND_HOLD_USD = 0.15;
export const BUILD_HOLD_USD = 0.08;

export class DemoFindError extends Error {
  constructor(
    readonly code:
      | "demo_search_unavailable"
      | "demo_search_exhausted"
      | "demo_credit_exhausted"
      | "demo_access_blocked"
      | "demo_nothing_found",
  ) {
    super(code);
    this.name = "DemoFindError";
  }
}

/** The HTTP status each demo route answers a refusal with. */
export const DEMO_FIND_STATUS: Record<DemoFindError["code"], number> = {
  demo_search_unavailable: 503,
  demo_search_exhausted: 402,
  demo_credit_exhausted: 402,
  demo_access_blocked: 403,
  demo_nothing_found: 422,
};

export interface FoundLead {
  company: string | null;
  job_title: string | null;
  location: string | null;
  linkedin_url: string | null;
  /** The employer's domain, as the finder or its LinkedIn page states it. */
  company_domain?: string | null;
  /** The finder's verified work address. */
  email?: string | null;
}

/** A whole number of credits; a bad value allows none. */
export function creditLimit(raw: string | undefined, fallback: number): number {
  const text = raw?.trim();
  if (text === undefined || text === "") return fallback;
  const value = Number(text);
  return Number.isInteger(value) && value > 0 ? value : 0;
}

/** One visitor's monthly search limit. */
export function visitorSearchCap(): number {
  return creditLimit(
    process.env.DEMO_TAVILY_VISITOR_CREDITS,
    DEFAULT_VISITOR_CREDITS,
  );
}

/** Counts web searches against the visitor's and the shared monthly limit. */
export function visitorSearchMeter(inviteId: string): SearchMeter {
  return {
    take: () =>
      takeSearch(
        inviteId,
        visitorSearchCap(),
        creditLimit(
          process.env.DEMO_TAVILY_GLOBAL_CREDITS,
          DEFAULT_GLOBAL_CREDITS,
        ),
      ),
    exhausted: false,
    failed: false,
  };
}

/** Runs `find` within the visitor's limits and charges what it cost. */
export async function metered<T>(
  inviteId: string,
  holdUsd: number,
  find: () => Promise<T>,
): Promise<T> {
  if (!isTavilyConfigured() || !isAiConfigured()) {
    throw new DemoFindError("demo_search_unavailable");
  }

  const hold = await reserveBudget(inviteId, holdUsd);
  if (hold.status === "invalid") {
    throw new DemoFindError("demo_access_blocked");
  }
  if (hold.status === "exhausted") {
    throw new DemoFindError("demo_credit_exhausted");
  }

  const meter = visitorSearchMeter(inviteId);

  return trackSpend(hold.charge_id, () =>
    searchMeter.run(meter, async () => {
      try {
        return await find();
      } catch (error) {
        // A search that was refused or uncountable explains the failure.
        if (meter.exhausted) throw new DemoFindError("demo_search_exhausted");
        if (meter.failed) throw new DemoFindError("demo_search_unavailable");
        throw error;
      }
    }),
  );
}

async function search(
  query: string,
  includeDomains?: string[],
): Promise<TavilyResult[]> {
  const { results } = await searchTavily({
    query,
    maxResults: 6,
    includeDomains,
  });
  return trimResults(results, { limit: 6 });
}

async function readPerson(
  fullName: string,
  results: TavilyResult[],
) {
  const extraction = await generateJson({
    schema: leadAutofillExtractionSchema,
    instructions: LEAD_AUTOFILL_INSTRUCTIONS,
    prompt: buildLeadAutofillPrompt({ fullName, company: null, results }),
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
  return { extraction, grounded };
}

async function fromProfile(
  fullName: string,
  url: string,
): Promise<FoundLead> {
  const path = linkedInPath(url);
  if (path.kind !== "profile" || path.slug === null) {
    throw new DemoFindError("demo_nothing_found");
  }

  // The app's own exact-page search first; the name is added only if it misses.
  const exact = await searchLinkedInProfilePage(path.slug);
  let page = exact === null ? null : trimResults([exact], { limit: 1 })[0];
  page ??= findExactLinkedInResult(
    await search(`"${fullName}" linkedin profile`),
    "profile",
    path.slug,
  );
  if (page === null) throw new DemoFindError("demo_nothing_found");

  const snippet = extractLeadFromSnippet(page);
  // As in the app, a failed model read leaves what the snippet itself states.
  let read: ReturnType<typeof groundLeadExtraction> | null = null;
  try {
    read = groundLeadExtraction(
      await generateJson({
        schema: leadExtractionSchema,
        instructions: LEAD_EXTRACTION_INSTRUCTIONS,
        prompt: buildLeadExtractionPrompt(url, [page]),
      }),
      [page],
    );
  } catch (error) {
    console.error(
      "demo find: profile read failed:",
      error instanceof Error ? error.name : "unknown error",
    );
  }

  return {
    company: read?.company ?? snippet.company ?? null,
    job_title: read?.job_title ?? snippet.job_title ?? null,
    location: read?.location ?? snippet.location ?? null,
    linkedin_url: url,
  };
}

async function fromDomain(
  fullName: string,
  domain: string,
): Promise<FoundLead> {
  const results = await search(`"${fullName}" ${domain}`);
  if (results.length === 0) throw new DemoFindError("demo_nothing_found");

  const { extraction, grounded } = await readPerson(fullName, results);
  const companies = [grounded.company, domain.split(".")[0]];
  const ground = (url: string | null, from: TavilyResult[]) =>
    groundLinkedInUrl(url, from, { fullName, companies });

  let linkedin = ground(
    cleanAutoText(extraction.linkedin_url, 500),
    results,
  );
  if (linkedin === null) {
    // Optional: a refused or failed search keeps what is already found.
    try {
      const profiles = await search(
        `"${fullName}" ${grounded.company ?? domain}`,
        ["linkedin.com"],
      );
      for (const result of profiles) {
        linkedin ??= ground(result.url, profiles);
      }
    } catch (error) {
      console.error(
        "demo find: profile search failed:",
        error instanceof Error ? error.name : "unknown error",
      );
    }
  }

  return {
    company: grounded.company,
    job_title: grounded.job_title,
    location: grounded.location,
    linkedin_url: linkedin,
  };
}

/** One more search for a city the profile did not state. */
async function locate(
  fullName: string,
  found: FoundLead,
): Promise<FoundLead> {
  if (found.location !== null) return found;
  const location = await findWebLocation({
    fullName,
    company: found.company,
    email: null,
  });
  return { ...found, location };
}

/** As in the app, the person's own profile page is the best source. */
async function complete(
  fullName: string,
  domain: string,
  found: FoundLead,
  given: string | null,
): Promise<FoundLead> {
  let result = { ...found, linkedin_url: given ?? found.linkedin_url };
  let profile = given ?? found.linkedin_url;
  if (given === null && (profile === null || /\d/.test(profile)) && found.company !== null) {
    // The same profile search the app falls back on.
    try {
      profile =
        (await findLinkedInProfileUrl({
          fullName,
          company: found.company,
          domain,
        })) ?? profile;
      result = { ...found, linkedin_url: profile };
    } catch {
      // Left blank.
    }
  }
  if (profile !== null) {
    try {
      const own = await fromProfile(fullName, profile);
      // A page naming a former employer keeps its old title too.
      const current = isSameEmployer(domain, found.company ?? "", own.company);
      result = {
        company: found.company ?? own.company,
        job_title: (current ? own.job_title : null) ?? found.job_title,
        location: own.location ?? found.location,
        linkedin_url: profile,
      };
    } catch {
      // The first search's fields stand.
    }
  }
  return locate(fullName, result);
}

/** What the finder states wins over what the web was read to say. */
function withPerson(
  found: FoundLead,
  person: EmailFinderResult | null,
): FoundLead {
  if (person === null) return found;
  return {
    ...found,
    company: person.company ?? found.company,
    job_title: person.position ?? found.job_title,
    location: person.location ?? found.location,
    linkedin_url: person.linkedinUrl ?? found.linkedin_url,
    email: isDisplayableStatus(person.status) ? person.email : null,
  };
}

const NOTHING: FoundLead = {
  company: null,
  job_title: null,
  location: null,
  linkedin_url: null,
};

/** The web's reading, or blanks when only the finder knows this person. */
async function readOr(
  reading: Promise<FoundLead>,
  person: Promise<EmailFinderResult | null>,
): Promise<[FoundLead, EmailFinderResult | null]> {
  const [read, asked] = await Promise.allSettled([reading, person]);
  const answer = asked.status === "fulfilled" ? asked.value : null;
  if (read.status === "fulfilled") return [read.value, answer];
  if (answer?.position || answer?.email) return [NOTHING, answer];
  throw read.reason;
}

export async function findDemoLead(input: {
  inviteId: string;
  fullName: string;
  identifier: string;
  profileUrl?: string;
}): Promise<FoundLead> {
  const given = classifyIdentifier(input.profileUrl ?? "");
  const profileUrl = given.kind === "linkedin" ? given.url : null;
  const identifier = classifyIdentifier(input.identifier);
  if (identifier.kind === "linkedin") {
    return metered(input.inviteId, FIND_HOLD_USD, async () => {
      const [read, person] = await readOr(
        fromProfile(input.fullName, identifier.url),
        demoFindPerson({
          fullName: input.fullName,
          linkedinHandle: identifier.url,
        }),
      );
      const found = withPerson(
        { ...read, linkedin_url: identifier.url },
        person,
      );
      const filled = await fillRole(input.fullName, found.company, found);
      const located = await locate(input.fullName, filled);
      return {
        ...located,
        location: await completeLocation(located.location, {
          context: located.company,
          unresolved: "blank",
        }),
        company_domain:
          person?.domain ??
          (located.company
            ? await linkedInCompanyDomain(located.company)
            : null),
      };
    });
  }
  if (identifier.kind === "domain") {
    return metered(input.inviteId, FIND_HOLD_USD, async () => {
      const { domain } = identifier;
      const [[read, person], record] = await Promise.all([
        readOr(
          fromDomain(input.fullName, domain),
          demoFindPerson({ fullName: input.fullName, domain }),
        ),
        findCompanyData({ domain }),
      ]);
      // The domain names the company, whatever employer the web states.
      const atDomain = (found: FoundLead): FoundLead => {
        const company = domainCompanyName(domain, {
          record: record?.name,
          stated: [found.company, person?.company],
        });
        return {
          ...found,
          company,
          job_title:
            person?.position ??
            (isSameEmployer(domain, company, found.company)
              ? found.job_title
              : null),
        };
      };
      const completed = await complete(
        input.fullName,
        domain,
        atDomain(withPerson(read, person)),
        profileUrl,
      );
      const result = atDomain(withPerson(completed, person));
      const filled = await fillRole(input.fullName, result.company, result);
      // The profile the visitor gave is kept over any other.
      return {
        ...filled,
        location: await completeLocation(filled.location, {
          context: filled.company,
          unresolved: "blank",
        }),
        linkedin_url: profileUrl ?? filled.linkedin_url,
      };
    });
  }
  throw new DemoFindError("demo_nothing_found");
}
