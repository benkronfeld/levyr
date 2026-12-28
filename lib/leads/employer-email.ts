import "server-only";

import {
  hasDisplayableEmail,
  lookupEmailCached,
  type EmailLookup,
} from "@/lib/finder/service";
import { ProviderError } from "@/lib/providers/http";

import { linkedInCompanyDomain } from "./employer-domain";
import { companyDomain, savedDomain } from "./work-email";

export interface EmployerEmail {
  /** The lookup that found an address, else the last answer; null if none. */
  lookup: EmailLookup | null;
  /** True when the finder itself failed. */
  failed: boolean;
}

/**
 * A LinkedIn contact's work email. The finder is asked by name and domain,
 * never by profile link, safest domain first: one search results tie to this
 * person, then the saved company's website, then the domain the employer's
 * LinkedIn page states, then a website search. Each later one is tried only
 * when those before it gave no address.
 */
export async function findEmployerEmail(input: {
  fullName: string;
  company: string | null;
  knownDomain?: string | null;
  job_title?: string | null;
  location?: string | null;
}): Promise<EmployerEmail> {
  const { fullName, company } = input;
  const person = {
    email: null,
    job_title: input.job_title ?? null,
    location: input.location ?? null,
  };
  const sources = [
    async () => input.knownDomain ?? null,
    async () => (company ? savedDomain(company) : null),
    async () => (company ? linkedInCompanyDomain(company) : null),
    async () => (company ? companyDomain(company, person) : null),
  ];

  const asked = new Set<string>();
  const answer: EmployerEmail = { lookup: null, failed: false };
  for (const source of sources) {
    try {
      const domain = await source();
      if (!domain || asked.has(domain)) continue;
      asked.add(domain);
      const lookup = await lookupEmailCached({ fullName, domain, company });
      answer.lookup = lookup;
      if (hasDisplayableEmail(lookup)) return answer;
    } catch (error) {
      // An answer of "nothing there" is not a failure.
      if (error instanceof ProviderError && error.kind === "no_result") continue;
      console.error(
        "employer email lookup failed:",
        error instanceof Error ? error.name : "unknown_error",
      );
      answer.failed = true;
    }
  }
  return answer;
}
