import { withRequestDeadline } from "@/lib/finder/deadline";
import "server-only";

import { priorityFromJobTitle } from "@/lib/autofill/priority";
import { employerDomain } from "@/lib/bio/service";
import {
  isCompanyName,
  prepareCompany,
} from "@/lib/companies/ensure";
import { companyFromEmail } from "@/lib/companies/from-email";
import { createLead } from "@/lib/supabase/leads";
import { DataError } from "@/lib/supabase/pg-errors";
import { withUsageFeature } from "@/lib/usage/context";
import type { LeadRow } from "@/lib/leads/types";

import { fieldsFromDomain, fieldsFromLinkedIn } from "./add-service";
import { classifyIdentifier } from "./auto-create";
import { duplicateEmailNotice } from "./notices";
import { draftBio, withBio } from "./person-bio";
import { leadCreateSchema, type LeadCreateInput } from "./schema";
import { companyDomain, workEmail } from "./work-email";

/** What research adds about this person, or null when there is nowhere to look. */
async function research(input: LeadCreateInput, company: string | null) {
  const options = { email: !input.email };
  // A typed profile is who they are; no other profile is searched for.
  const typed = classifyIdentifier(input.linkedin_url ?? "");
  if (typed.kind === "linkedin") {
    try {
      return await fieldsFromLinkedIn(typed.url, input.full_name, options);
    } catch (error) {
      // A profile that cannot be read still leaves the company to search.
      if (company === null) throw error;
    }
  }
  // "Stealth" or "Freelance" has no website to find anyone at.
  if (company === null || !isCompanyName(company)) return null;
  const { email, job_title, location } = input;
  const domain = await companyDomain(company, { email, job_title, location });
  if (domain === null) return null;
  return fieldsFromDomain(input.full_name, domain, options);
}

const RESEARCHED = [
  "email",
  "company",
  "job_title",
  "location",
  "linkedin_url",
] as const;

/** Fills each blank on its own, so one odd value does not cost the rest. */
function withFound(
  typed: LeadCreateInput,
  found: Partial<Record<(typeof RESEARCHED)[number], string | null>>,
): LeadCreateInput {
  let merged = typed;
  for (const field of RESEARCHED) {
    if (merged[field] || !found[field]) continue;
    const next = leadCreateSchema.safeParse({
      ...merged,
      [field]: found[field],
    });
    if (next.success) merged = next.data;
  }
  return merged;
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

  let merged = typed;
  try {
    const found = await withUsageFeature("add_lead", () =>
      research(input, company),
    );
    if (found !== null) merged = withFound(typed, found);
    // An employer learned from the profile is built before it shows.
    if (company === null && merged.company) {
      await prepareCompany(merged.company, {
        email: merged.email,
        job_title: merged.job_title,
        location: merged.location,
      });
    }
    // Still no address: try once more at the company as it is now saved.
    const employer = merged.company;
    if (!merged.email && employer && isCompanyName(employer)) {
      const address = await withUsageFeature("add_lead", () =>
        workEmail(merged.full_name, employer, {
          email: null,
          job_title: merged.job_title,
          location: merged.location,
        }),
      );
      merged = withFound(merged, { email: address });
    }
  } catch (error) {
    console.error(
      "add contact research failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
  }
  return merged;
}

export interface TypedLeadResult {
  lead: LeadRow;
  /** What the owner should know about the add; null when nothing. */
  notice: string | null;
}

/** Add contact: everything findable is filled in before it is saved. */
export function addTypedLead(
  input: LeadCreateInput,
): Promise<TypedLeadResult> {
  return withRequestDeadline(() => researchAndCreate(input));
}

async function researchAndCreate(
  input: LeadCreateInput,
): Promise<TypedLeadResult> {
  const draft = (who: LeadCreateInput) =>
    draftBio({
      fullName: who.full_name,
      company: who.company,
      domain: employerDomain(who.email),
    });
  // With the company typed, the bio need not wait for the research.
  const early = input.company ? draft(input) : null;
  const data = await filled(input);
  const bio = early ?? draft(data);
  data.priority ??= priorityFromJobTitle(data.job_title);
  try {
    return { lead: await withBio(await createLead(data), bio), notice: null };
  } catch (error) {
    // A researched address that another contact holds is dropped, and said so.
    const duplicate =
      error instanceof DataError && error.code === "duplicate_email";
    if (!duplicate || input.email || !data.email) throw error;
    const lead = await withBio(await createLead({ ...data, email: null }), bio);
    return { lead, notice: duplicateEmailNotice(data.email) };
  }
}
