import { normalizeCompanyName } from "@/lib/profile/match";

import { websiteMatchesName } from "./official-site";

/*
 * A lookup by company domain names that domain's company, whatever employer a
 * web page or an old profile states for the person. Pure.
 */

/** "nardelloandco.com" as "Nardelloandco", when nothing names the company. */
function fromLabel(domain: string): string {
  const label = domain.replace(/^www\./, "").split(".")[0] ?? domain;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * The name of the company at `domain`: the finder's record of the domain, else
 * a name the domain spells, else the name its own site declares.
 */
export function domainCompanyName(
  domain: string,
  names: {
    record?: string | null;
    site?: string | null;
    /** Employers stated for the person, which may be former ones. */
    stated?: readonly (string | null | undefined)[];
  },
): string {
  if (names.record) return names.record;
  const spelled = [names.site, ...(names.stated ?? [])].find(
    (name): name is string => !!name && websiteMatchesName(name, domain),
  );
  return spelled ?? names.site ?? fromLabel(domain);
}

/**
 * False when a source names a different employer, so its job title belongs to
 * another job. A source that names none is taken as the same.
 */
export function isSameEmployer(
  domain: string,
  company: string,
  other: string | null | undefined,
): boolean {
  if (!other) return true;
  const [a, b] = [company, other].map(normalizeCompanyName);
  return a === b || websiteMatchesName(other, domain);
}
