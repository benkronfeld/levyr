import "server-only";

import { workDomains } from "./email-website";
import { fetchCompanyName } from "./site-name-service";

/**
 * The employer a work address points at, as its own site names it; null for a
 * personal or school address, or a site that names nothing.
 */
export async function companyFromEmail(
  email: string | null,
): Promise<string | null> {
  const [domain] = workDomains([email]);
  if (domain === undefined) return null;
  const name = (await fetchCompanyName(domain))?.trim() ?? "";
  return name === "" ? null : name.slice(0, 200);
}
