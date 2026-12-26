import "server-only";

import { priorityFromJobTitle } from "@/lib/autofill/priority";
import { websiteDomain } from "@/lib/bio/service";
import {
  CONFIRMED_BY_SEARCH,
  prepareCompany,
  searchWebsite,
  type Person,
} from "@/lib/companies/ensure";
import { findCompanyByName } from "@/lib/companies/for-lead";
import { companyFromEmail } from "@/lib/companies/from-email";
import { emailDomain } from "@/lib/email/domain";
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
 * A stored website may be a suggestion that merely spells the name, and could
 * be a namesake's; an address found there would be mailed. So it takes the
 * person's own work address, or a search confirmed against this person.
 */
async function trustedDomain(
  company: string,
  person: Person,
): Promise<string | null> {
  const rows = await listCompaniesByName([company]);
  const stored = websiteDomain(
    findCompanyByName(rows, company)?.website ?? null,
  );
  if (stored !== null && emailDomain(person.email) === stored) return stored;

  const found = await searchWebsite({
    name: company,
    people: [person],
    row: null,
  });
  if (found.reason !== CONFIRMED_BY_SEARCH) return null;
  const domain = websiteDomain(found.website);
  // Two different answers for one name mean neither is certain.
  return stored === null || stored === domain ? domain : null;
}

/** What research adds about this person, or null when nothing can be trusted. */
async function research(input: LeadCreateInput, company: string | null) {
  const options = { email: !input.email };
  // A typed profile is who they are; no other profile is searched for.
  const typed = classifyIdentifier(input.linkedin_url ?? "");
  if (typed.kind === "linkedin") {
    return fieldsFromLinkedIn(typed.url, input.full_name, options);
  }
  if (company === null) return null;
  const { email, job_title, location } = input;
  const domain = await trustedDomain(company, { email, job_title, location });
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
  const company =
    input.company || (await companyFromEmail(input.email)) || null;
  const { email, job_title, location, linkedin_url } = input;
  const person = { email, job_title, location };
  if (company !== null) await prepareCompany(company, person);
  const typed = company === null ? input : { ...input, company };
  if (typed.company && email && job_title && location && linkedin_url) {
    return typed;
  }

  try {
    const found = await withUsageFeature("add_lead", () =>
      research(input, company),
    );
    if (found === null) return typed;
    const merged = leadCreateSchema.safeParse({
      ...typed,
      email: typed.email ?? found.email,
      company: typed.company || found.company,
      job_title: typed.job_title ?? found.job_title,
      location: typed.location ?? found.location,
      linkedin_url: typed.linkedin_url ?? found.linkedin_url,
    });
    if (!merged.success) return typed;
    // An employer learned from the profile is built before it shows.
    if (company === null && merged.data.company) {
      await prepareCompany(merged.data.company, {
        email: merged.data.email,
        job_title: merged.data.job_title,
        location: merged.data.location,
      });
    }
    return merged.data;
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
