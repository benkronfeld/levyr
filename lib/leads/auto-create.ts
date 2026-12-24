/**
 * Input shapes and identifier classification for adding a lead from a name plus
 * a company domain or LinkedIn profile URL. Client-safe: no network access.
 *
 * The identifier is either a LinkedIn profile URL (the exact page is the
 * identity) or a company domain (the domain is the identity). Anything else is
 * rejected before any paid provider call is made.
 */

import { z } from "zod";

import { normalizeDomain, normalizeFullName } from "@/lib/finder/domain";
import { parseLinkedInUrl } from "@/lib/import/linkedin";

import { listIdsSchema } from "./schema";

const singleLine = (value: string) => !/[\r\n]/.test(value);

const fullNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(200, "Name must be 200 characters or fewer.")
  .refine(singleLine, "Name must be a single line.")
  .transform(normalizeFullName);

/**
 * True when the input names a linkedin.com host. The check runs before domain
 * normalization so a profile URL is never mistaken for a domain.
 */
function looksLikeLinkedIn(raw: string): boolean {
  return /(?:^|[/.])linkedin\.com(?:[/:?#]|$)/i.test(raw.trim());
}

/** A usable LinkedIn profile URL or company domain. */
export type ResolvedIdentifier =
  | { kind: "linkedin"; url: string }
  | { kind: "domain"; domain: string };

/** The classification of a pasted identifier, including why it was rejected. */
export type IdentifierClassification =
  | ResolvedIdentifier
  | { kind: "invalid_linkedin" }
  | { kind: "invalid_domain" };

/**
 * Classifies the identifier without fetching it. A linkedin.com host must be a
 * profile URL (`/in/<slug>`); a company page or any other LinkedIn section is
 * rejected rather than treated as a domain. Everything else must normalize to
 * a dotted hostname.
 */
export function classifyIdentifier(raw: string): IdentifierClassification {
  const trimmed = raw.trim();
  if (trimmed === "") return { kind: "invalid_domain" };

  if (looksLikeLinkedIn(trimmed)) {
    const parsed = parseLinkedInUrl(trimmed, "profile");
    return parsed.kind === "profile" && parsed.url !== null
      ? { kind: "linkedin", url: parsed.url }
      : { kind: "invalid_linkedin" };
  }

  const domain = normalizeDomain(trimmed);
  return domain === null
    ? { kind: "invalid_domain" }
    : { kind: "domain", domain };
}

/** The POST /api/leads body: a name, one identifier, and at least one list. */
export const leadAutoCreateSchema = z.object({
  full_name: fullNameSchema,
  identifier: z
    .string()
    .trim()
    .min(1, "Enter a company domain or LinkedIn URL.")
    .max(500, "The identifier must be 500 characters or fewer."),
  list_ids: listIdsSchema,
});

export type LeadAutoCreateInput = z.infer<typeof leadAutoCreateSchema>;
