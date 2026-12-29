import "server-only";

import { employerDomain } from "@/lib/bio/service";
import { prepareTypedCompany } from "@/lib/companies/ensure";
import { createLead } from "@/lib/supabase/leads";
import type { LeadRow } from "@/lib/leads/types";

import { draftBio, withBio } from "./person-bio";
import type { LeadManualInput } from "./schema";

/**
 * Add contact: saves exactly what was typed, so a blank stays blank. Only the
 * bios and the company's logo are found, before the contact appears.
 */
export async function addTypedLead(input: LeadManualInput): Promise<LeadRow> {
  const bio = draftBio({
    fullName: input.full_name,
    company: input.company,
    domain: employerDomain(input.email),
  });
  await prepareTypedCompany(input.company);
  return withBio(await createLead(input), bio);
}
