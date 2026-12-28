import "server-only";

import {
  hasDisplayableEmail,
  lookupEmailCached,
  type EmailLookup,
} from "@/lib/finder/service";
import { parseLinkedInUrl } from "@/lib/import/linkedin";
import { websiteMatchesName } from "@/lib/companies/official-site";
import { normalizeCompanyName } from "@/lib/profile/match";
import { ProviderError } from "@/lib/providers/http";

import { linkedInCompanyDomain } from "./employer-domain";
import { companyDomain, savedDomain } from "./work-email";

export interface EmployerEmail {
  /** The lookup that found an address, else the last answer; null if none. */
  lookup: EmailLookup | null;
  /** True when the finder itself failed. */
  failed: boolean;
  /** What the finder states about the person behind the profile link. */
  profile: EmailLookup | null;
}

/**
 * A LinkedIn contact's work email. The finder is asked by the profile link
 * first, which it resolves to the person's current employer. With no address
 * from that, it is asked by name and domain, safest first: the finder's own
 * employer domain is already covered, then one search results tie to this
 * person, the saved company's website, the domain the employer's LinkedIn page
 * states, and a website search. Each is tried only when those before it gave no
 * address.
 */
export async function findEmployerEmail(input: {
  fullName: string;
  company: string | null;
  knownDomain?: string | null;
  linkedinUrl?: string | null;
  job_title?: string | null;
  location?: string | null;
}): Promise<EmployerEmail> {
  const { fullName } = input;
  // Replaced when the finder says the person now works somewhere else.
  let { company, knownDomain } = input;
  const person = {
    email: null,
    job_title: input.job_title ?? null,
    location: input.location ?? null,
  };
  const sources = [
    async () => knownDomain ?? null,
    async () => (company ? savedDomain(company) : null),
    async () => (company ? linkedInCompanyDomain(company) : null),
    async () => (company ? companyDomain(company, person) : null),
  ];

  const asked = new Set<string>();
  const answer: EmployerEmail = { lookup: null, failed: false, profile: null };
  if (input.linkedinUrl && isProfile(input.linkedinUrl)) {
    try {
      const profile = await lookupEmailCached({
        fullName,
        company,
        linkedinHandle: input.linkedinUrl,
      });
      answer.profile = profile;
      answer.lookup = profile;
      if (hasDisplayableEmail(profile)) return answer;
      // The finder has searched this domain for them already.
      if (profile.domain) asked.add(profile.domain);
      // A former employer's address is never looked for.
      if (profile.company) {
        if (company && !isSameName(company, profile.company)) {
          company = profile.company;
          knownDomain = null;
        }
      } else if (
        profile.domain &&
        company &&
        !websiteMatchesName(company, profile.domain)
      ) {
        // They may have moved, and the new employer is not named.
        return answer;
      }
    } catch (error) {
      logFailure(answer, error);
    }
  }
  for (const source of sources) {
    try {
      const domain = await source();
      if (!domain || asked.has(domain)) continue;
      asked.add(domain);
      const lookup = await lookupEmailCached({ fullName, domain, company });
      answer.lookup = lookup;
      if (hasDisplayableEmail(lookup)) return answer;
    } catch (error) {
      logFailure(answer, error);
    }
  }
  return answer;
}

function isSameName(a: string, b: string): boolean {
  return normalizeCompanyName(a) === normalizeCompanyName(b);
}

function isProfile(url: string): boolean {
  return parseLinkedInUrl(url, "profile").kind === "profile";
}

/** An answer of "nothing there" is not a failure. */
function logFailure(answer: EmployerEmail, error: unknown): void {
  if (error instanceof ProviderError && error.kind === "no_result") return;
  console.error(
    "employer email lookup failed:",
    error instanceof Error ? error.name : "unknown_error",
  );
  answer.failed = true;
}
