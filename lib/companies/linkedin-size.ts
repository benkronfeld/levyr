/*
 * Reads a company's size band and page address from search results for its
 * LinkedIn page. Only the search results are read; LinkedIn itself is never
 * fetched. Client-safe.
 */

import { parseLinkedInUrl } from "@/lib/import/linkedin";
import type { TavilyResult } from "@/lib/providers/tavily-format";

const SIZE_LINE =
  /company size[^0-9a-z]{0,12}(\d[\d,]*\s*[-–]\s*\d[\d,]*|\d[\d,]*\+)\s*employees/i;
/** The same band as a page's header states it, after the follower count. */
const HEADER_SIZE =
  /followers\s*[•·|]\s*(\d[\d,]*\s*[-–]\s*\d[\d,]*|\d[\d,]*\+)\s*employees/i;

const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The `/company/<slug>` of a LinkedIn URL, else null. */
function companySlug(url: string): string | null {
  try {
    const { hostname, pathname } = new URL(url);
    if (!/(^|\.)linkedin\.com$/i.test(hostname)) return null;
    return /^\/company\/([^/]+)/i.exec(pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * Whether a company page is this company's. With a website, the page must name
 * the company and state that domain, or be named after the domain. Without one,
 * only a two-word-or-longer name matching the page's address counts.
 */
function isOwnPage(
  result: TavilyResult,
  slug: string,
  name: string,
  host: string | null,
): boolean {
  if (host === null) {
    return /\s/.test(name.trim()) && compact(slug) === compact(name);
  }
  const escaped = host.replace(/[.]/g, "\\.");
  const statesHost = new RegExp(
    `(^|[^a-z0-9.-]|www\\.)${escaped}(?![a-z0-9-]|\\.[a-z])`,
    "i",
  ).test(result.content);
  return (
    compact(slug) === compact(host.split(".")[0] ?? "") ||
    compact(slug) === compact(host) ||
    (statesHost && compact(result.title).includes(compact(name)))
  );
}

/**
 * The results on this company's own page. Regional and tab addresses of a page
 * count as one. Beside the page named after the domain, a look-alike such as
 * `acme-com` is dropped.
 */
function ownPages(
  results: readonly TavilyResult[],
  name: string,
  host: string | null,
): { slug: string; result: TavilyResult }[] {
  const own = results.flatMap((result) => {
    const slug = companySlug(result.url)?.toLowerCase();
    return slug !== undefined && isOwnPage(result, slug, name, host)
      ? [{ slug, result }]
      : [];
  });
  const label = compact(host?.split(".")[0] ?? "");
  if (host === null || !own.some((page) => compact(page.slug) === label)) {
    return own;
  }
  return own.filter((page) => compact(page.slug) !== compact(host));
}

/**
 * The address of this company's own LinkedIn page among the results, or null
 * when none or more than one qualifies.
 */
export function readLinkedInCompanyUrl(
  results: readonly TavilyResult[],
  name: string,
  host: string | null,
): string | null {
  const own = new Set(ownPages(results, name, host).map((page) => page.slug));
  // The page named after the domain is the company's, beside any others.
  const label = compact(host?.split(".")[0] ?? "");
  const named = [...own].filter((slug) => compact(slug) === label);
  const slugs = named.length === 1 ? named : [...own];
  if (slugs.length !== 1) return null;
  const { kind, url } = parseLinkedInUrl(
    `https://www.linkedin.com/company/${slugs[0]}`,
    "company",
  );
  return kind === "company" && url !== null ? url.toLowerCase() : null;
}

const bandsOf = (results: readonly TavilyResult[]) => {
  const sizes = new Set<string>();
  for (const result of results) {
    const match =
      SIZE_LINE.exec(result.content) ?? HEADER_SIZE.exec(result.content);
    if (match !== null) sizes.add(match[1]!.replace(/\s*[-–]\s*/, "-"));
  }
  return sizes.size === 1 ? [...sizes][0]! : null;
};

/** The results for exactly this `/company/<slug>` page. */
export function pageResults(
  results: readonly TavilyResult[],
  page: string,
): TavilyResult[] {
  const wanted = companySlug(page)?.toLowerCase();
  return results.filter(
    (result) =>
      wanted !== undefined &&
      companySlug(result.url)?.toLowerCase() === wanted,
  );
}

/** The band this exact page states, whatever other pages share its name. */
export function readPageSize(
  results: readonly TavilyResult[],
  page: string,
): string | null {
  return bandsOf(pageResults(results, page));
}

/** The band stated by this company's own page; pages that disagree give null. */
export function readLinkedInSize(
  results: readonly TavilyResult[],
  name: string,
  host: string | null,
): string | null {
  return bandsOf(ownPages(results, name, host).map((page) => page.result));
}

const LEGAL_SUFFIX = /[\s,]+(inc|llc|ltd|plc|corp|corporation|gmbh)\.?$/i;

/**
 * The LinkedIn page of the company of this name, when no website is known to
 * check it against: its address or its title is that name exactly. Two pages
 * that only share the title give null.
 */
export function readNamedLinkedInPage(
  results: readonly TavilyResult[],
  name: string,
): string | null {
  const wanted = compact(name.replace(LEGAL_SUFFIX, ""));
  if (wanted === "") return null;

  const bySlug = new Set<string>();
  const byTitle = new Set<string>();
  for (const result of results) {
    const slug = companySlug(result.url)?.toLowerCase();
    if (slug === undefined) continue;
    const title = result.title.split(/\s[|:-]\s|:\s/)[0] ?? "";
    if (compact(slug) === wanted) bySlug.add(slug);
    else if (compact(title.replace(LEGAL_SUFFIX, "")) === wanted) {
      byTitle.add(slug);
    }
  }

  const slugs = bySlug.size > 0 ? [...bySlug] : [...byTitle];
  if (slugs.length !== 1) return null;
  const page = parseLinkedInUrl(
    `https://www.linkedin.com/company/${slugs[0]}`,
    "company",
  );
  return page.kind === "company" ? page.url : null;
}
