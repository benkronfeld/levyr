import "server-only";

import { websiteDomain } from "@/lib/companies/domains";
import { searchWebsite, type Person } from "@/lib/companies/ensure";
import { workDomains } from "@/lib/companies/email-website";
import { findCompanyByName } from "@/lib/companies/for-lead";
import { hasDisplayableEmail, lookupEmailCached } from "@/lib/finder/service";
import { listCompaniesByName } from "@/lib/supabase/companies";

/** The domain of the saved company of this name. Never throws. */
export async function savedDomain(company: string): Promise<string | null> {
  try {
    const rows = await listCompaniesByName([company]);
    const saved = findCompanyByName(rows, company)?.website;
    return saved ? websiteDomain(saved) : null;
  } catch (error) {
    console.error(
      "saved company domain failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return null;
  }
}

/**
 * Where the person's employer takes mail: their own work address, the saved
 * company's website, else a website search. Null when none is known.
 */
export async function companyDomain(
  company: string,
  person: Person,
): Promise<string | null> {
  const [own] = workDomains([person.email]);
  if (own !== undefined) return own;
  try {
    const rows = await listCompaniesByName([company]);
    const saved = findCompanyByName(rows, company)?.website;
    if (saved) return websiteDomain(saved);
    const found = await searchWebsite({
      name: company,
      people: [person],
      row: null,
    });
    return websiteDomain(found.website);
  } catch (error) {
    console.error(
      "company domain lookup failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return null;
  }
}

/** The finder's verified address for this person at their company, or null. */
export async function workEmail(
  fullName: string,
  company: string,
  person: Person,
): Promise<string | null> {
  const domain = await companyDomain(company, person);
  if (domain === null) return null;
  try {
    const lookup = await lookupEmailCached({ fullName, domain, company });
    return hasDisplayableEmail(lookup) ? lookup.email : null;
  } catch (error) {
    console.error(
      "work email lookup failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return null;
  }
}
