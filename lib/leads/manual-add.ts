import "server-only";

import { prepareTypedCompany } from "@/lib/companies/ensure";
import { createLead } from "@/lib/supabase/leads";
import type { LeadRow } from "@/lib/leads/types";

import type { LeadManualInput } from "./schema";

/**
 * Add contact: saves exactly what was typed, so a blank stays blank. Only the
 * company's logo is found, before the contact appears.
 */
export async function addTypedLead(input: LeadManualInput): Promise<LeadRow> {
  await prepareTypedCompany(input.company);
  return createLead(input);
}
