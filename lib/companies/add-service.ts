import "server-only";

import { findCompanyFacts } from "@/lib/companies/enrich";
import { scheduleCompanyBio, scheduleCompanyLogo } from "@/lib/bio/schedule";
import { createCompany } from "@/lib/supabase/companies";
import { withUsageFeature } from "@/lib/usage/context";
import type { CompanyRow } from "@/lib/companies/types";

/**
 * Adds one company from a name and its website. The website is the identity the
 * user supplied; location and employee-count band come from one grounded Tavily
 * search and a DeepSeek extraction — the same pipeline the bio and table
 * autofill features use. A missing key, a provider failure, or an ungrounded
 * answer leaves those fields empty rather than guessing, and never fails the
 * add.
 */
export async function addCompanyFromWebsite(input: {
  name: string;
  website: string;
  list_id: string;
}): Promise<CompanyRow> {
  return withUsageFeature("add_company", () => enrichAndCreateCompany(input));
}

async function enrichAndCreateCompany(
  input: Parameters<typeof addCompanyFromWebsite>[0],
): Promise<CompanyRow> {
  const { location, industry, size, linkedin_url } =
    await findCompanyFacts(input);

  const company = await createCompany({
    name: input.name,
    website: input.website,
    location,
    industry,
    size,
    linkedin_url,
    list_id: input.list_id,
  });
  scheduleCompanyBio(company.id);
  scheduleCompanyLogo({
    name: company.name,
    website: company.website,
    saved: true,
  });
  return company;
}
