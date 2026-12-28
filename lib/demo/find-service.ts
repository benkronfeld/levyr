import "server-only";

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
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
import { classifyIdentifier } from "@/lib/leads/auto-create";
import { linkedInCompanyDomain } from "@/lib/leads/employer-domain";
import {
  findLinkedInProfileUrl,
  searchLinkedInProfilePage,
} from "@/lib/import/linkedin-page";
import { findWebLocation } from "@/lib/leads/location-service";
import { fillRole } from "@/lib/leads/role";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { trimResults, type TavilyResult } from "@/lib/providers/tavily-format";

import { reserveBudget, settleBudget, takeSearch } from "./budget";
import { searchMeter, type SearchMeter } from "./search-meter";

/**
 * Find contact on the public demo: real web searches and a
 * grounded read of them, within a per-visitor and a shared monthly limit. No
 * email is looked up, since the demo has no finder, and nothing is stored or
 * logged but counts.
 */

const DEFAULT_VISITOR_CREDITS = 150;
const DEFAULT_GLOBAL_CREDITS = 750;
/**
 * Held from the visitor's AI credit per find that reaches the model; above what
 * its model calls cost. A find that never does gets the hold back.
 */
export const FIND_HOLD_USD = 0.01;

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
  /** The employer's domain as its LinkedIn page states it. */
  company_domain?: string | null;
}

/** A whole number of credits; a bad value allows none. */
export function creditLimit(raw: string | undefined, fallback: number): number {
  const text = raw?.trim();
  if (text === undefined || text === "") return fallback;
  const value = Number(text);
  return Number.isInteger(value) && value > 0 ? value : 0;
}

type Ask = typeof generateJson;

/** Counts web searches against the visitor's and the shared monthly limit. */
export function visitorSearchMeter(inviteId: string): SearchMeter {
  return {
    take: () =>
      takeSearch(
        inviteId,
        creditLimit(
          process.env.DEMO_TAVILY_VISITOR_CREDITS,
          DEFAULT_VISITOR_CREDITS,
        ),
        creditLimit(
          process.env.DEMO_TAVILY_GLOBAL_CREDITS,
          DEFAULT_GLOBAL_CREDITS,
        ),
      ),
    exhausted: false,
    failed: false,
  };
}

/**
 * Runs `find` within the visitor's limits. It calls `charge` before any model
 * call it makes without `ask`.
 */
export async function metered<T>(
  inviteId: string,
  find: (ask: Ask, charge: () => void) => Promise<T>,
): Promise<T> {
  if (!isTavilyConfigured() || !isDeepseekConfigured()) {
    throw new DemoFindError("demo_search_unavailable");
  }

  const hold = await reserveBudget(inviteId, FIND_HOLD_USD);
  if (hold.status === "invalid") {
    throw new DemoFindError("demo_access_blocked");
  }
  if (hold.status === "exhausted") {
    throw new DemoFindError("demo_credit_exhausted");
  }

  const meter = visitorSearchMeter(inviteId);

  let asked = false;
  const ask: Ask = (input) => {
    asked = true;
    return generateJson(input);
  };

  return searchMeter.run(meter, async () => {
    try {
      return await find(ask, () => {
        asked = true;
      });
    } catch (error) {
      // A search that was refused or uncountable explains the failure.
      if (meter.exhausted) throw new DemoFindError("demo_search_exhausted");
      if (meter.failed) throw new DemoFindError("demo_search_unavailable");
      throw error;
    } finally {
      if (!asked) await release(hold.charge_id);
    }
  });
}

/** Gives back a hold that paid for no model call. */
async function release(chargeId: string): Promise<void> {
  try {
    await settleBudget(chargeId, 0, {
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
    });
  } catch {
    // The hold simply stays.
    console.error("demo find: release failed");
  }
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
  ask: Ask,
  fullName: string,
  results: TavilyResult[],
) {
  const extraction = await ask({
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
  ask: Ask,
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
      await ask({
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
  ask: Ask,
  fullName: string,
  domain: string,
): Promise<FoundLead> {
  const results = await search(`"${fullName}" ${domain}`);
  if (results.length === 0) throw new DemoFindError("demo_nothing_found");

  const { extraction, grounded } = await readPerson(ask, fullName, results);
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
  charge: () => void,
  fullName: string,
  found: FoundLead,
): Promise<FoundLead> {
  if (found.location !== null) return found;
  charge();
  const location = await findWebLocation({
    fullName,
    company: found.company,
    email: null,
  });
  return { ...found, location };
}

/** As in the app, the person's own profile page is the best source. */
async function complete(
  ask: Ask,
  charge: () => void,
  fullName: string,
  domain: string,
  found: FoundLead,
): Promise<FoundLead> {
  let result = found;
  let profile = found.linkedin_url;
  if ((profile === null || /\d/.test(profile)) && found.company !== null) {
    // The same profile search the app falls back on.
    try {
      charge();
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
      const own = await fromProfile(ask, fullName, profile);
      result = {
        company: own.company ?? found.company,
        job_title: own.job_title ?? found.job_title,
        location: own.location ?? found.location,
        linkedin_url: profile,
      };
    } catch {
      // The first search's fields stand.
    }
  }
  return locate(charge, fullName, result);
}

export async function findDemoLead(input: {
  inviteId: string;
  fullName: string;
  identifier: string;
}): Promise<FoundLead> {
  const identifier = classifyIdentifier(input.identifier);
  if (identifier.kind === "linkedin") {
    return metered(input.inviteId, async (ask, charge) => {
      const found = await fromProfile(ask, input.fullName, identifier.url);
      const filled = await fillRole(input.fullName, found.company, found, ask);
      const located = await locate(charge, input.fullName, filled);
      return {
        ...located,
        company_domain: located.company
          ? await linkedInCompanyDomain(located.company)
          : null,
      };
    });
  }
  if (identifier.kind === "domain") {
    return metered(input.inviteId, async (ask, charge) => {
      const found = await fromDomain(ask, input.fullName, identifier.domain);
      const completed = await complete(
        ask,
        charge,
        input.fullName,
        identifier.domain,
        found,
      );
      return fillRole(input.fullName, completed.company, completed, ask);
    });
  }
  throw new DemoFindError("demo_nothing_found");
}
