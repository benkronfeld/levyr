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

import { leadUpdateSchema, listIdsSchema } from "./schema";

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

const optionalIdentifier = z
  .string()
  .trim()
  .max(500, "Must be 500 characters or fewer.")
  .nullish();

/**
 * The POST /api/leads body: a name, a company website or a LinkedIn profile URL
 * (or both), and at least one list. Any other column may be typed too; a typed
 * value is kept and only the blank ones are researched.
 */
export const leadAutoCreateSchema = z
  .object({
    full_name: fullNameSchema,
    domain: optionalIdentifier,
    linkedin_url: optionalIdentifier,
    list_ids: listIdsSchema,
    ...leadUpdateSchema.pick({
      email: true,
      phone: true,
      company: true,
      job_title: true,
      location: true,
      priority: true,
    }).shape,
  })
  .transform((input, context) => {
    const reject = (path: string, message: string) =>
      context.addIssue({ code: "custom", path: [path], message });
    let domain: string | null = null;
    let linkedin_url: string | null = null;
    if (input.domain) {
      const read = classifyIdentifier(input.domain);
      if (read.kind === "domain") domain = read.domain;
      else reject("domain", "Enter a website like acme.com.");
    }
    if (input.linkedin_url) {
      const read = classifyIdentifier(input.linkedin_url);
      if (read.kind === "linkedin") linkedin_url = read.url;
      else reject("linkedin_url", "Paste a LinkedIn profile URL.");
    }
    if (!input.domain && !input.linkedin_url) {
      // Its own path: the message belongs to both boxes.
      reject("identifiers", "Enter a website or a LinkedIn URL.");
    }
    return { ...input, domain, linkedin_url };
  });

export type LeadAutoCreateInput = z.infer<typeof leadAutoCreateSchema>;
