/**
 * Pure helpers for LinkedIn import: find the exact profile/company page among
 * search results and read its public snippet deterministically. Client-safe.
 *
 * The search engine returns many people with the same name, so the importer
 * only ever trusts the result whose URL is the pasted page. Everything below
 * reads that one page's snippet (title and content); no LinkedIn page is
 * fetched.
 */

import type { TavilyResult } from "@/lib/providers/tavily-format";

export type LinkedInPageKind = "profile" | "company";

export interface LinkedInPath {
  kind: LinkedInPageKind | null;
  slug: string | null;
}

const MAX_TEXT = 200;

/** Reads `/in/<slug>` or `/company/<slug>` from any linkedin.com URL. */
export function linkedInPath(url: string): LinkedInPath {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: null, slug: null };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) {
    return { kind: null, slug: null };
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  const section = segments[0]?.toLowerCase();
  const slug = segments[1] ?? null;

  if (slug === null || slug === "") return { kind: null, slug: null };
  if (section === "in") return { kind: "profile", slug };
  if (section === "company") return { kind: "company", slug };
  return { kind: null, slug: null };
}

/**
 * Picks the one result that is the pasted page. Locale suffixes
 * (`/in/<slug>/ar`) still match; a shallower path wins over a deeper one.
 */
export function findExactLinkedInResult(
  results: readonly TavilyResult[],
  expected: LinkedInPageKind,
  slug: string,
): TavilyResult | null {
  const wanted = slug.trim().toLowerCase();
  if (wanted === "") return null;

  let best: TavilyResult | null = null;
  let bestDepth = Number.POSITIVE_INFINITY;

  for (const result of results) {
    const path = linkedInPath(result.url);
    if (path.kind !== expected || path.slug === null) continue;
    if (path.slug.toLowerCase() !== wanted) continue;

    let depth = Number.POSITIVE_INFINITY;
    try {
      depth = new URL(result.url).pathname.split("/").filter(Boolean).length;
    } catch {
      depth = Number.POSITIVE_INFINITY;
    }

    if (best === null || depth < bestDepth) {
      best = result;
      bestDepth = depth;
    }
  }

  return best;
}

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Strips the decorators LinkedIn adds to a title or headline. */
function stripTrailingNoise(value: string): string {
  return collapse(
    value
      .replace(/\s*[|·]\s*LinkedIn\s*$/i, "")
      .replace(/\s*[-–—]\s*LinkedIn\s*$/i, "")
      .replace(/\s*(\.\.\.|…)\s*$/, ""),
  )
    .replace(/^[\s\-–—|·]+/, "")
    .replace(/[\s\-–—|·]+$/, "")
    .replace(/[.,;:]$/, "")
    .trim();
}

function matchLine(content: string, pattern: RegExp): string | null {
  const match = pattern.exec(content);
  if (match === null) return null;
  const value = collapse(match[1] ?? "");
  return value === "" ? null : value;
}

function cleanText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = collapse(value)
    .replace(/^["“'‘]+|["”'’]+$/g, "")
    .replace(/[.,;:]$/, "")
    .trim();
  if (text === "" || text.length > MAX_TEXT) return null;
  return text;
}

function cleanName(value: string | null | undefined): string | null {
  const text = cleanText(stripTrailingNoise(value ?? ""));
  if (text === null) return null;
  if (/linkedin/i.test(text)) return null;
  if (text.split(" ").length > 6) return null;
  return text;
}

/** Splits `Name - Headline` title patterns from the search result. */
function readTitle(result: TavilyResult): {
  name: string | null;
  headline: string | null;
} {
  const title = stripTrailingNoise(result.title);
  const separator = title.indexOf(" - ");
  if (separator === -1) return { name: cleanName(title), headline: null };

  const name = cleanName(title.slice(0, separator));
  const headline = cleanText(
    stripTrailingNoise(title.slice(separator + 3)),
  );
  return { name, headline };
}

/** `Title at Company`, or `Title, Company` when that is unambiguous. */
export function splitHeadline(headline: string | null): {
  jobTitle: string | null;
  company: string | null;
} {
  if (headline === null) return { jobTitle: null, company: null };

  const at = headline.lastIndexOf(" at ");
  if (at > 0) {
    const jobTitle = cleanText(headline.slice(0, at));
    const company = cleanText(headline.slice(at + 4));
    if (jobTitle !== null && company !== null) return { jobTitle, company };
  }

  // Pipe-separated headlines list skills and past employers, not one company.
  if (headline.includes("|")) return { jobTitle: cleanText(headline), company: null };

  const parts = headline.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 2) {
    const jobTitle = cleanText(parts[0]);
    const company = cleanText(parts[1]);
    if (jobTitle !== null && company !== null) return { jobTitle, company };
  }

  return { jobTitle: cleanText(headline), company: null };
}

interface ExperienceEntry {
  jobTitle: string | null;
  company: string | null;
  current: boolean;
  startYear: number | null;
}

const EXPERIENCE_HEADING = /^#{1,2}\s*Experience\s*$/im;

interface ContentRange {
  start: number;
  end: number;
}

/** The experience section, from its heading to the next heading. */
function experienceRange(content: string): ContentRange | null {
  const heading = EXPERIENCE_HEADING.exec(content);
  if (heading === null) return null;

  const afterHeading = heading.index + heading[0].length;
  const rest = content.slice(afterHeading);
  const nextHeading = /^#{1,2}\s/m.exec(rest);

  return {
    start: heading.index,
    end: nextHeading === null ? content.length : afterHeading + nextHeading.index,
  };
}

function readStartYear(dates: string): number | null {
  const match = /\b(19\d{2}|20\d{2})\b/.exec(dates);
  return match === null ? null : Number(match[1]);
}

function readExperience(content: string): ExperienceEntry[] {
  const range = experienceRange(content);
  if (range === null) return [];

  const block = content.slice(range.start, range.end);
  const entries: ExperienceEntry[] = [];

  for (const rawLine of block.split("\n")) {
    const line = rawLine.trim();
    if (!line.startsWith("- ")) continue;

    const body = line.slice(2).trim();
    const withDates = /^(.+?)\s+at\s+(.+?)\s*\(([^)]*)\)\s*$/.exec(body);
    const plain = withDates === null ? /^(.+?)\s+at\s+(.+)$/.exec(body) : null;
    const match = withDates ?? plain;
    if (match === null) continue;

    const jobTitle = cleanText(match[1]);
    const company = cleanText(match[2]);
    if (company === null) continue;

    const dates = withDates?.[3] ?? "";
    entries.push({
      jobTitle,
      company,
      current: /\b(present|now|current)\b/i.test(dates),
      startYear: readStartYear(dates),
    });
  }

  return entries.length > 0 ? entries : readHeadedExperience(block);
}

/** The other layout: "### Title", then the company, then the dates. */
function readHeadedExperience(block: string): ExperienceEntry[] {
  return block
    .split(/^###\s+/m)
    .slice(1)
    .flatMap((section) => {
      const [title = "", employer = "", dates = ""] = section
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const company = cleanText(employer);
      if (company === null || !/\b(19|20)\d{2}\b|present/i.test(dates)) {
        return [];
      }
      return [
        {
          jobTitle: cleanText(title),
          company,
          current: /\b(present|now|current)\b/i.test(dates),
          startYear: readStartYear(dates),
        },
      ];
    });
}

const CORPORATE_SUFFIXES = new Set([
  "ag",
  "co",
  "company",
  "corp",
  "corporation",
  "gmbh",
  "group",
  "holdings",
  "inc",
  "incorporated",
  "limited",
  "llc",
  "ltd",
  "plc",
  "sa",
]);

/** Lowercase, strip accents and punctuation, collapse whitespace. */
function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function matchWords(value: string): string[] {
  return normalizeForMatch(value)
    .split(" ")
    .filter((word) => word.length >= 3);
}

function coreCompanyWords(company: string): string[] {
  return matchWords(company).filter((word) => !CORPORATE_SUFFIXES.has(word));
}

function coveredBy(words: readonly string[], vocabulary: ReadonlySet<string>): number {
  if (words.length === 0) return 0;
  let shared = 0;
  for (const word of words) if (vocabulary.has(word)) shared += 1;
  return shared / words.length;
}

/** How much of a role's title appears in the profile's self-description. */
function titleOverlap(title: string | null, description: string): number {
  if (title === null) return 0;
  return coveredBy(matchWords(title), new Set(matchWords(description)));
}

/** True when every distinctive word of the company appears in the text. */
function companyMentioned(company: string | null, description: string): boolean {
  if (company === null) return false;
  const core = coreCompanyWords(company);
  if (core.length === 0) return false;
  const vocabulary = new Set(matchWords(description));
  return core.every((word) => vocabulary.has(word));
}

/** Two company names that share their distinctive words ("Alphabet Inc." / "Alphabet"). */
function sameCompany(left: string | null, right: string | null): boolean {
  if (left === null || right === null) return false;
  const leftWords = coreCompanyWords(left);
  const rightWords = coreCompanyWords(right);
  if (leftWords.length === 0 || rightWords.length === 0) return false;

  const leftSet = new Set(leftWords);
  const rightSet = new Set(rightWords);
  return (
    leftWords.every((word) => rightSet.has(word)) ||
    rightWords.every((word) => leftSet.has(word))
  );
}

const SIDE_ROLE =
  /\b(advisor|adviser|board member|board director|board of directors|consultant|mentor|investor|venture partner|operating partner|strategic advisor)\b/i;

/** Common role words; a sparse title segment containing one is a job title. */
const ROLE_WORD =
  /\b(ceo|cto|cfo|coo|chief|founder|co-founder|president|engineer|manager|director|partner|analyst|consultant|designer|scientist|developer|architect|lead|head|owner|principal|officer|executive|intern|student|professor|researcher|advisor|adviser|board)\b/i;

function isSideRole(title: string | null): boolean {
  return title !== null && SIDE_ROLE.test(title);
}

const FORMER_ROLE = /\b(former|formerly|retired|ex)\b/i;

/** A headline that describes a past role must not outrank the experience list. */
function describesPastRole(title: string | null): boolean {
  return title !== null && FORMER_ROLE.test(title);
}

/**
 * Everything the person says about themselves outside the experience list:
 * the headline, plus the About text (or any prose the snippet carries). A
 * company named here is the role the profile puts forward as primary.
 */
function describeProfile(content: string, headline: string | null): string {
  const range = experienceRange(content);
  const withoutExperience =
    range === null
      ? content
      : `${content.slice(0, range.start)}${content.slice(range.end)}`;

  const prose = withoutExperience
    .split("\n")
    .filter((line) => !/^#{1,2}\s/.test(line.trim()))
    .join("\n");

  return `${headline ?? ""}\n${prose}`;
}

function scoreEntry(
  entry: ExperienceEntry,
  description: string,
  latestStartYear: number | null,
): number {
  let score = 0;

  if (companyMentioned(entry.company, description)) score += 6;

  const overlap = titleOverlap(entry.jobTitle, description);
  score += overlap >= 0.6 ? 4 : Math.round(overlap * 3);

  // A side role is only penalized when the profile does not name it.
  if (isSideRole(entry.jobTitle) && overlap < 0.5) score -= 3;

  if (entry.startYear !== null && latestStartYear !== null) {
    const years = Math.max(0, latestStartYear - entry.startYear);
    score += Math.min(10, years) * 0.3;
  }

  return score;
}

/** The best-supported current role; ties keep the profile's own order. */
function pickMainEntry(
  entries: readonly ExperienceEntry[],
  description: string,
): ExperienceEntry {
  let latestStartYear: number | null = null;
  for (const entry of entries) {
    if (entry.startYear === null) continue;
    latestStartYear =
      latestStartYear === null
        ? entry.startYear
        : Math.max(latestStartYear, entry.startYear);
  }

  let best = entries[0];
  let bestScore = scoreEntry(best, description, latestStartYear);

  for (const entry of entries.slice(1)) {
    const score = scoreEntry(entry, description, latestStartYear);
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }

  return best;
}

interface RoleChoice {
  company: string | null;
  jobTitle: string | null;
}

function toRole(entry: ExperienceEntry): RoleChoice {
  return { company: entry.company, jobTitle: entry.jobTitle };
}

/**
 * Chooses the person's main current role. The newest LinkedIn experience is
 * not always it — a recently added advisor or board seat can sit above the
 * real job — so the headline and About text decide when they name a role,
 * with tenure and role type as fallbacks.
 */
function chooseMainRole(
  content: string,
  headline: string | null,
  fromHeadline: RoleChoice,
): RoleChoice {
  const entries = readExperience(content);
  const description = describeProfile(content, headline);
  const current = entries.filter((entry) => entry.current);
  const headlineIsCurrent =
    fromHeadline.company !== null && !describesPastRole(fromHeadline.jobTitle);

  if (current.length === 0) {
    if (headlineIsCurrent) return fromHeadline;
    const first = entries[0];
    return first === undefined ? fromHeadline : toRole(first);
  }

  const atHeadlineCompany =
    !headlineIsCurrent
      ? []
      : current.filter((entry) => sameCompany(entry.company, fromHeadline.company));

  if (atHeadlineCompany.length > 0) {
    return toRole(pickMainEntry(atHeadlineCompany, description));
  }

  // The headline names one company and the experience list holds only side
  // roles: the profile is describing the job the list does not show.
  if (headlineIsCurrent && current.every((entry) => isSideRole(entry.jobTitle))) {
    return fromHeadline;
  }

  return toRole(pickMainEntry(current, description));
}

/**
 * A LinkedIn location as "City, State". A trailing country is dropped from a
 * "City, Region, Country" line; a region or metro area with no comma is kept
 * as written ("Greater Boston", "San Francisco Bay Area").
 */
export function formatLinkedInLocation(
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;

  const text = collapse(value)
    .replace(/^["“'‘]+|["”'’]+$/g, "")
    .trim();
  if (text === "") return null;

  const parts = text
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  if (parts.length === 0) return null;

  const cityState = parts.length >= 3 ? parts.slice(0, 2) : parts;
  const result = cityState.join(", ");
  return result === "" || result.length > MAX_TEXT ? null : result;
}

/**
 * A sparse LinkedIn result ("Name - Company | LinkedIn") uses the title to
 * name the employer, not a job title. Returns that company when the snippet
 * carries no experience or headline field to read instead, and null when the
 * segment reads like a role ("CEO", "Software Engineer") or the title is not
 * in the `Name - Segment` form.
 */
export function companyFromSparseTitle(
  result: TavilyResult,
): string | null {
  if (EXPERIENCE_HEADING.test(result.content)) return null;
  if (/^Headline:/im.test(result.content)) return null;

  const title = collapse(
    result.title.replace(/\s*[|·]\s*LinkedIn\s*$/i, ""),
  );
  const separator = title.indexOf(" - ");
  if (separator === -1) return null;

  const segment = cleanName(title.slice(separator + 3));
  if (segment === null) return null;
  if (/\bat\b/i.test(segment) || segment.includes(",")) return null;
  if (ROLE_WORD.test(segment)) return null;
  return segment;
}

export interface SnippetLead {
  full_name: string | null;
  company: string | null;
  job_title: string | null;
  location: string | null;
}

/**
 * Reads name, current company, current title, and location from one LinkedIn
 * profile snippet. Values the snippet does not state are null; nothing is
 * guessed.
 */
export function extractLeadFromSnippet(result: TavilyResult): SnippetLead {
  const title = readTitle(result);
  const heading = cleanName(matchLine(result.content, /^#\s+(.+)$/m));
  const headline =
    cleanText(matchLine(result.content, /^Headline:\s*(.+)$/im)) ??
    title.headline;

  // A sparse result's title segment is the employer, not a job title.
  const sparseCompany = companyFromSparseTitle(result);
  const fromHeadline =
    sparseCompany === null
      ? splitHeadline(headline)
      : { jobTitle: null, company: sparseCompany };
  const main = chooseMainRole(result.content, headline, fromHeadline);

  return {
    full_name: heading ?? title.name,
    company: main.company ?? fromHeadline.company,
    job_title: main.jobTitle ?? fromHeadline.jobTitle,
    location: formatLinkedInLocation(
      matchLine(result.content, /^Location:\s*(.+)$/im),
    ),
  };
}

