/** Pure company contacts: people matched to a company by name. Client-safe. */

import { normalizeCompanyName } from "./match";
import type { CompanyContact } from "./types";

/**
 * People whose company text matches the company's name, sorted by name. Someone
 * in no list has been removed (or their list deleted) and is not shown anywhere
 * else, so they are not a contact.
 */
export function companyContacts(
  companyName: string,
  people: readonly (CompanyContact & {
    company: string | null;
    list_ids: readonly string[];
  })[],
): CompanyContact[] {
  const wanted = normalizeCompanyName(companyName);
  if (wanted === "") return [];

  return people
    .filter(
      (person) =>
        person.list_ids.length > 0 &&
        normalizeCompanyName(person.company ?? "") === wanted,
    )
    .map(({ id, full_name, job_title, email }) => ({
      id,
      full_name,
      job_title,
      email,
    }))
    .sort(
      (a, b) =>
        a.full_name.localeCompare(b.full_name) || a.id.localeCompare(b.id),
    );
}
