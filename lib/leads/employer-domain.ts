import "server-only";

import { isCompanyName } from "@/lib/companies/ensure";
import { readNamedLinkedInPage } from "@/lib/companies/linkedin-size";
import { searchLinkedInCompany } from "@/lib/companies/size";
import { findCompanyData } from "@/lib/finder/generect-company";

/**
 * The website domain an employer states on its own LinkedIn page: the page is
 * found by the company's name, and the finder's record for that page gives the
 * domain. Null when no one page is certainly theirs. Never throws.
 */
export async function linkedInCompanyDomain(
  company: string,
): Promise<string | null> {
  if (!isCompanyName(company)) return null;
  const results = await searchLinkedInCompany(company, null);
  const page = readNamedLinkedInPage(results, company);
  if (page === null) return null;
  return (await findCompanyData({ linkedin_url: page }))?.domain ?? null;
}
