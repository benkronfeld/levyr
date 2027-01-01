/**
 * Input shapes for Find company: a name plus a company domain or LinkedIn
 * company page. Client-safe: no network access.
 */

import { z } from "zod";

import { normalizeDomain } from "@/lib/finder/domain";
import { companyManualSchema, companyUpdateSchema } from "@/lib/companies/schema";
import { parseLinkedInUrl } from "@/lib/import/linkedin";

export type CompanyIdentifier =
  | { kind: "linkedin"; url: string }
  /** `linkedin` is the company page, when both were given. */
  | { kind: "domain"; domain: string; linkedin?: string };

export const LINKEDIN_COMPANY_MESSAGE = "Paste a LinkedIn company URL.";
export const COMPANY_DOMAIN_MESSAGE = "Enter a website like acme.com.";
export const COMPANY_NOTHING_FOUND =
  "The company was added, but no details were found. Check the spelling of the name and the domain.";

/**
 * A linkedin.com address must be a company page (`/company/<slug>`); anything
 * else must be a dotted hostname. Null when it is neither.
 */
export function classifyCompanyIdentifier(
  raw: string,
): CompanyIdentifier | null {
  const trimmed = raw.trim();
  if (/(?:^|[/.])linkedin\.com(?:[/:?#]|$)/i.test(trimmed)) {
    const parsed = parseLinkedInUrl(trimmed, "company");
    return parsed.kind === "company" && parsed.url !== null
      ? { kind: "linkedin", url: parsed.url }
      : null;
  }
  const domain = normalizeDomain(trimmed);
  return domain === null ? null : { kind: "domain", domain };
}

const optionalIdentifier = z
  .string()
  .trim()
  .max(500, "Must be 500 characters or fewer.")
  .nullish();

/**
 * The POST /api/companies/find body: a name, and a website or a LinkedIn company
 * page (or both). Any other column may be typed too; a typed value is kept and
 * only the blank ones are researched. Priority and tags are never researched.
 */
export const companyFindSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter a name.")
      .max(200, "Name must be 200 characters or fewer.")
      .refine((value) => !/[\r\n]/.test(value), "Name must be a single line."),
    domain: optionalIdentifier,
    linkedin_url: optionalIdentifier,
    list_id: z.uuid("Choose a valid list."),
    ...companyUpdateSchema.pick({
      location: true,
      industry: true,
      size: true,
      priority: true,
    }).shape,
    tags: companyManualSchema.shape.tags,
  })
  .transform((input, context) => {
    const reject = (path: string, message: string) =>
      context.addIssue({ code: "custom", path: [path], message });
    let domain: string | null = null;
    let linkedin_url: string | null = null;
    if (input.domain) {
      const read = classifyCompanyIdentifier(input.domain);
      if (read?.kind === "domain") domain = read.domain;
      else reject("domain", COMPANY_DOMAIN_MESSAGE);
    }
    if (input.linkedin_url) {
      const read = classifyCompanyIdentifier(input.linkedin_url);
      if (read?.kind === "linkedin") linkedin_url = read.url;
      else reject("linkedin_url", LINKEDIN_COMPANY_MESSAGE);
    }
    if (!input.domain && !input.linkedin_url) {
      // Its own path: the message belongs to both boxes.
      reject("identifiers", "Enter a website or a LinkedIn URL.");
    }
    return { ...input, domain, linkedin_url };
  });

export type CompanyFindInput = z.infer<typeof companyFindSchema>;

/** What to research: the domain leads, and a page given with it is kept. */
export function companyIdentifier(input: {
  domain: string | null;
  linkedin_url: string | null;
}): CompanyIdentifier | null {
  const { domain, linkedin_url } = input;
  if (domain !== null) {
    return linkedin_url === null
      ? { kind: "domain", domain }
      : { kind: "domain", domain, linkedin: linkedin_url };
  }
  return linkedin_url === null ? null : { kind: "linkedin", url: linkedin_url };
}
