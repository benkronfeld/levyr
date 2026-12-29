/** Client-safe: which "Company" values name a company. */

import { normalizeCompanyName } from "@/lib/profile/match";

/** Values people put in "Company" that name no company. */
const NOT_A_COMPANY: ReadonlySet<string> = new Set([
  "confidential",
  "freelance",
  "freelancer",
  "independent",
  "self employed",
  "self",
  "stealth",
  "stealth startup",
  "unemployed",
]);

/** False for blanks and values like "Freelance" that name no company. */
export function isCompanyName(name: string): boolean {
  const key = normalizeCompanyName(name);
  return key !== "" && !NOT_A_COMPANY.has(key);
}
