/**
 * Decides whether a website is a company's own, so a logo is shown only when
 * that is certain and initials otherwise. Pure.
 *
 * The domain must spell the whole company name. Initials, partial names, and
 * page titles are never enough: each can point at another organization.
 */

import { normalizeCompanyName } from "@/lib/profile/match";

/** Second levels under a country code, as in "bbc.co.uk". */
const COUNTRY_SECOND_LEVELS = new Set([
  "ac",
  "co",
  "com",
  "edu",
  "gov",
  "net",
  "org",
]);

const squash = (value: string): string =>
  value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The spellings of a name that a domain may use. */
function spellings(name: string): Set<string> {
  const full = squash(name.normalize("NFKC").replace(/&/g, " and "));
  const short = normalizeCompanyName(name);
  const found = new Set([full, squash(short), squash(short.replace(/^the /, ""))]);
  found.delete("");
  return found;
}

interface Site {
  /** The registrable domain, e.g. "bbc.co.uk". */
  host: string;
  /** True for a country form such as "co.uk". */
  regional: boolean;
}

/** The URL's registrable domain, when that domain spells the name. */
function matchingSite(wanted: Set<string>, url: string): Site | null {
  let hostname: string;
  try {
    hostname = new URL(url.includes("://") ? url : `https://${url}`).hostname;
  } catch {
    return null;
  }

  const parts = hostname.toLowerCase().replace(/\.$/, "").split(".");
  if (parts.length < 2) return null;
  const regional =
    parts.length > 2 &&
    parts[parts.length - 1].length === 2 &&
    COUNTRY_SECOND_LEVELS.has(parts[parts.length - 2]);
  const domain = parts.slice(regional ? -3 : -2);

  // The second form covers names written as domains, such as "Character.ai".
  return wanted.has(squash(domain[0])) || wanted.has(squash(domain.join("")))
    ? { host: domain.join("."), regional }
    : null;
}

/** True when the website's domain spells the company's name. */
export function websiteMatchesName(name: string, website: string): boolean {
  return matchingSite(spellings(name), website) !== null;
}

/**
 * The company's website among search results, or null when no domain spells
 * the name or several unrelated ones do.
 */
export function pickOfficialSite(
  name: string,
  results: readonly { title: string; url: string }[],
): string | null {
  const wanted = spellings(name);
  const sites = new Map<string, Site>();
  for (const { url } of results) {
    const site = matchingSite(wanted, url);
    if (site !== null) sites.set(site.host, site);
  }

  const all = [...sites.values()];
  if (all.length === 1) return `https://${all[0].host}`;

  // A ".com" beside its own country forms is one company; "acme.com" beside
  // "acme.io" may be two.
  const com = all.find(({ host, regional }) => !regional && host.endsWith(".com"));
  return com !== undefined && all.every((site) => site === com || site.regional)
    ? `https://${com.host}`
    : null;
}
