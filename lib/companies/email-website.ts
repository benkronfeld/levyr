/** What people's work addresses say about their company's website. Pure. */

import { PUBLIC_MAIL_DOMAINS } from "@/lib/autofill/prompts";

import { websiteMatchesName } from "./official-site";

/** Employer-looking domains: never a personal mailbox or a school. */
export function workDomains(emails: readonly (string | null)[]): string[] {
  const found = emails.flatMap((email) => {
    const domain = email?.split("@")[1]?.trim().toLowerCase() ?? "";
    return domain === "" ||
      PUBLIC_MAIL_DOMAINS.has(domain) ||
      /\.edu(\.[a-z]{2})?$/.test(domain)
      ? []
      : [domain];
  });
  return [...new Set(found)];
}

/** The website a work domain gives, only when one domain spells the name. */
export function emailWebsite(
  name: string,
  emails: readonly (string | null)[],
): string | null {
  const matches = workDomains(emails).filter((domain) =>
    websiteMatchesName(name, domain),
  );
  return matches.length === 1 ? `https://${matches[0]}` : null;
}
