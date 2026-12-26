import "server-only";

import { priorityFromJobTitle } from "@/lib/autofill/priority";
import { websiteDomain } from "@/lib/bio/service";
import { prepareCompany } from "@/lib/companies/ensure";
import { findCompanyByName } from "@/lib/companies/for-lead";
import { companyFromEmail } from "@/lib/companies/from-email";
import { listCompaniesByName } from "@/lib/supabase/companies";
import { createLead } from "@/lib/supabase/leads";
import { DataError } from "@/lib/supabase/pg-errors";
import { withUsageFeature } from "@/lib/usage/context";
import type { LeadRow } from "@/lib/leads/types";

import { fieldsFromDomain, withBio } from "./add-service";
import { leadCreateSchema, type LeadCreateInput } from "./schema";

/** The named company's website domain, once it has been built. */
async function companyDomain(company: string): Promise<string | null> {
  const rows = await listCompaniesByName([company]);
  return websiteDomain(findCompanyByName(rows, company)?.website ?? null);
}

/**
 * The blanks of a typed contact, researched from their company's domain. What
 * was typed always wins, and a failed lookup changes nothing.
 */
async function filled(input: LeadCreateInput): Promise<LeadCreateInput> {
  const company = input.company || (await companyFromEmail(input.email));
  if (!company) return input;
  const { email, job_title, location } = input;
  await prepareCompany(company, { email, job_title, location });
  const typed = { ...input, company };

  try {
    const domain = await companyDomain(company);
    if (domain === null) return typed;
    const found = await withUsageFeature("add_lead", () =>
      fieldsFromDomain(input.full_name, domain),
    );
    const merged = leadCreateSchema.safeParse({
      ...typed,
      email: typed.email ?? found.email,
      job_title: typed.job_title ?? found.job_title,
      location: typed.location ?? found.location,
      linkedin_url: typed.linkedin_url ?? found.linkedin_url,
    });
    return merged.success ? merged.data : typed;
  } catch (error) {
    console.error(
      "add contact research failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return typed;
  }
}

/** Add contact: everything findable is filled in before it is saved. */
export async function addTypedLead(input: LeadCreateInput): Promise<LeadRow> {
  const data = await filled(input);
  data.priority ??= priorityFromJobTitle(data.job_title);
  try {
    return await withBio(await createLead(data));
  } catch (error) {
    // A researched address that another contact holds is dropped, not fatal.
    const duplicate =
      error instanceof DataError && error.code === "duplicate_email";
    if (!duplicate || input.email || !data.email) throw error;
    return withBio(await createLead({ ...data, email: null }));
  }
}
