import "server-only";

import { writePersonBio, type BioResult } from "@/lib/bio/service";
import { saveLeadBio } from "@/lib/supabase/leads";
import { withUsageFeature } from "@/lib/usage/context";

import type { LeadRow } from "./types";

/**
 * Starts a new person's bio before they are saved, so it is written while the
 * rest is looked up. Never rejects.
 */
export function draftBio(input: {
  fullName: string;
  company: string | null;
  domain: string | null;
}): Promise<BioResult | null> {
  return withUsageFeature("lead_bio", () => writePersonBio(input)).catch(
    (error: unknown) => {
      console.error(
        "add lead bio failed:",
        error instanceof Error ? error.name : "unknown_error",
      );
      return null;
    },
  );
}

/** Saves the drafted bio; a stored bio is kept, and a failure leaves it blank. */
export async function withBio(
  lead: LeadRow,
  draft: Promise<BioResult | null>,
): Promise<LeadRow> {
  const result = await draft;
  if (lead.bio?.trim() || !result?.bio) return lead;
  try {
    await saveLeadBio(lead.id, result.bio, result.sources);
  } catch (error) {
    console.error(
      "saveLeadBio failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
  }
  return { ...lead, bio: result.bio };
}
