import "server-only";

import { priorityFromJobTitle } from "@/lib/autofill/priority";
import { websiteDomain } from "@/lib/bio/service";
import { prepareCompany } from "@/lib/companies/ensure";
import { findCompanyByName } from "@/lib/companies/for-lead";
import { companyFromEmail } from "@/lib/companies/from-email";
import { pickOfficialSite } from "@/lib/companies/official-site";
import { emailDomain } from "@/lib/email/domain";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { listCompaniesByName } from "@/lib/supabase/companies";
import { createLead } from "@/lib/supabase/leads";
import { DataError } from "@/lib/supabase/pg-errors";
import { withUsageFeature } from "@/lib/usage/context";
import type { LeadRow } from "@/lib/leads/types";

import {
  fieldsFromDomain,
  fieldsFromLinkedIn,
  withBio,
} from "./add-service";
import { classifyIdentifier } from "./auto-create";
import { leadCreateSchema, type LeadCreateInput } from "./schema";

/**
 * The company's domain, only when it is safe to look someone's email up there.
 * A company's stored website may be a suggestion that merely spells its name,
 * which could belong to a namesake; an address found there would be mailed.
 * So it takes the person's own work address, a company the owner listed, or a
 * search that points at the same domain by itself.
 */
async function trustedDomain(
  company: string,
  email: string | null,
): Promise<string | null> {
  const rows = await listCompaniesByName([company]);
  const row = findCompanyByName(rows, company);
  const domain = websiteDomain(row?.website ?? null);
  if (row === null || domain === null) return null;
  if (emailDomain(email) === domain || row.list_ids.length > 0) return domain;
  if (!isTavilyConfigured()) return null;
  const { results } = await searchTavily({
    query: `${company} official website`,
    maxResults: 8,
  });
  return websiteDomain(pickOfficialSite(company, results)) === domain
    ? domain
    : null;
}

/** What research adds about this person, or null when nothing can be trusted. */
async function research(input: LeadCreateInput, company: string) {
  const options = { email: !input.email };
  // A typed profile is who they are; no other profile is searched for.
  const typed = classifyIdentifier(input.linkedin_url ?? "");
  if (typed.kind === "linkedin") {
    return fieldsFromLinkedIn(typed.url, input.full_name, options);
  }
  const domain = await trustedDomain(company, input.email);
  if (domain === null) return null;
  const found = await fieldsFromDomain(input.full_name, domain, options);
  // A profile found by name must not bring an address from somewhere else.
  return emailDomain(found.email) === domain
    ? found
    : { ...found, email: null };
}

/**
 * The blanks of a typed contact, researched. What was typed always wins, and a
 * failed lookup changes nothing.
 */
async function filled(input: LeadCreateInput): Promise<LeadCreateInput> {
  const company = input.company || (await companyFromEmail(input.email));
  if (!company) return input;
  const { email, job_title, location, linkedin_url } = input;
  await prepareCompany(company, { email, job_title, location });
  const typed = { ...input, company };
  if (email && job_title && location && linkedin_url) return typed;

  try {
    const found = await withUsageFeature("add_lead", () =>
      research(input, company),
    );
    if (found === null) return typed;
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
