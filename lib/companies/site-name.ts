/**
 * Reads the company name a website declares about itself.
 *
 * Pure and client-safe: no network access, so the parser can be unit-tested.
 * The server-side fetcher lives in `site-name-service.ts`.
 */

/** Matches the `leads.company` column limit (`nullableText(200)`). */
const MAX_SITE_NAME_LENGTH = 100;
const MAX_SITE_NAME_WORDS = 12;

const META_TAG = /<meta\b[^>]*>/gi;
const TITLE_TAG = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i;
const HIDDEN_SCRIPT = /<\s*(?:script|style)\b[^>]*>[\s\S]*?<\s*\/\s*(?:script|style)\s*>/gi;
const ATTRIBUTE =
  /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;

/** Lowercase letters and digits only, for matching a name against a domain. */
function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Words and phrases a page puts in its title that name the page, not the
 * company. A title made only of these says nothing about the company. Stored
 * in the normalized form used for comparison.
 */
const GENERIC_NAMES = new Set(
  [
    "home",
    "homepage",
    "home page",
    "index",
    "welcome",
    "official site",
    "official website",
    "site",
    "untitled",
    "new tab",
    "loading",
    "login",
    "log in",
    "sign in",
    "just a moment",
    "attention required",
    "access denied",
    "page not found",
    "not found",
    "404 not found",
    "403 forbidden",
    "domain for sale",
    "buy this domain",
    "coming soon",
    "under construction",
    "error",
  ].map(normalizeForMatch),
);

/** Splits a title into its brand-like segments: "Home | Atano" → [Home, Atano]. */
const TITLE_SEPARATOR = /\s*[|·•»\\]\s*|\s+[–—-]\s+|\s*:\s*/;

interface Candidate {
  value: string;
  /** Lower is better: declared site names outrank title segments. */
  priority: number;
}

/** A numeric entity outside Unicode is dropped rather than throwing. */
function safeCodePoint(value: number): string {
  return Number.isFinite(value) && value >= 0 && value <= 0x10ffff
    ? String.fromCodePoint(value)
    : "";
}

function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      safeCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, decimal: string) =>
      safeCodePoint(Number.parseInt(decimal, 10)),
    )
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function parseAttributes(tag: string): Map<string, string> {
  const attributes = new Map<string, string>();
  ATTRIBUTE.lastIndex = 0;

  let match: RegExpExecArray | null = ATTRIBUTE.exec(tag);
  while (match !== null) {
    const name = match[1].toLowerCase();
    const value = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
    attributes.set(name, value);
    match = ATTRIBUTE.exec(tag);
  }

  return attributes;
}

/** The text a meta tag states, matched by `property` or `name`. */
function readMeta(html: string, keys: readonly string[]): string[] {
  const found: string[] = [];
  META_TAG.lastIndex = 0;

  let tag: RegExpExecArray | null = META_TAG.exec(html);
  while (tag !== null) {
    const attributes = parseAttributes(tag[0]);
    const key = (
      attributes.get("property") ??
      attributes.get("name") ??
      ""
    ).toLowerCase();
    const content = attributes.get("content") ?? "";

    if (keys.includes(key) && content.trim() !== "") {
      found.push(content);
    }

    tag = META_TAG.exec(html);
  }

  return found;
}

/** The page title with tags, entities, and surrounding whitespace removed. */
function readTitle(html: string): string {
  const match = TITLE_TAG.exec(html);
  if (match === null) return "";
  return decodeEntities(match[1].replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Common two-part public suffixes, so "acme.co.uk" yields "acme". */
const TWO_PART_SUFFIXES = new Set([
  "ac.uk",
  "co.in",
  "co.jp",
  "co.nz",
  "co.uk",
  "co.za",
  "com.au",
  "com.br",
  "com.cn",
  "com.hk",
  "com.mx",
  "com.sg",
  "com.tr",
  "gov.uk",
  "org.uk",
]);

/** The domain with its public suffix removed: "getatano.com" → "getatano". */
function domainLabel(domain: string): string {
  const labels = domain
    .trim()
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/\.$/, "")
    .split(".")
    .filter((label) => label !== "");

  if (labels.length <= 1) return normalizeForMatch(labels.join(""));

  const lastTwo = labels.slice(-2).join(".");
  const kept = TWO_PART_SUFFIXES.has(lastTwo)
    ? labels.slice(0, -2)
    : labels.slice(0, -1);

  return normalizeForMatch(kept.join(""));
}

/** True when a value is written as a domain rather than a name. */
function looksLikeDomain(value: string): boolean {
  return /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value.trim());
}

/** True when a candidate is usable as a company name. */
function isUsableName(value: string): boolean {
  const name = value.replace(/\s+/g, " ").trim();
  if (name === "" || name.length > MAX_SITE_NAME_LENGTH) return false;
  if (name.split(" ").length > MAX_SITE_NAME_WORDS) return false;
  if (!/[a-z]/i.test(name)) return false;
  // A page that calls itself by its domain has not named the company, and the
  // domain is exactly what the caller already has.
  if (looksLikeDomain(name)) return false;

  const normalized = normalizeForMatch(name);
  if (normalized === "") return false;
  if (GENERIC_NAMES.has(normalized)) return false;

  return true;
}

/**
 * The company name the page declares: `og:site_name`, then the web-app titles
 * browsers show, then the title's own brand segment. A candidate that matches
 * the domain wins over one that does not, which is what picks "Atano" out of
 * "Home | Atano" for getatano.com. Returns null when the page says nothing
 * usable (a placeholder or bot-check title).
 */
export function extractSiteName(html: string, domain: string): string | null {
  const cleaned = html.replace(HIDDEN_SCRIPT, "");

  const candidates: Candidate[] = [];
  const declared = [
    ...readMeta(cleaned, ["og:site_name"]),
    ...readMeta(cleaned, ["application-name"]),
    ...readMeta(cleaned, ["apple-mobile-web-app-title"]),
  ];
  declared.forEach((value, index) => {
    candidates.push({ value, priority: index });
  });

  const title = readTitle(cleaned);
  if (title !== "") {
    const segments = title
      .split(TITLE_SEPARATOR)
      .map((segment) => segment.trim())
      .filter((segment) => segment !== "");
    segments.forEach((segment, index) => {
      candidates.push({ value: segment, priority: declared.length + index });
    });
  }

  const usable = candidates.filter((candidate) => isUsableName(candidate.value));
  if (usable.length === 0) return null;

  const label = domainLabel(domain);

  // A candidate that repeats the domain's own label ("Acme" on acme.com) names
  // nothing new; it is kept only as a last resort, when the page offers no
  // distinct name.
  const distinct = usable.filter(
    (candidate) => label === "" || normalizeForMatch(candidate.value) !== label,
  );
  const pool = distinct.length > 0 ? distinct : usable;

  // A candidate the domain itself contains is the strongest signal that it is
  // the company's name rather than a page title.
  const matching = pool.filter((candidate) => {
    const normalized = normalizeForMatch(candidate.value);
    return (
      label !== "" && normalized.length >= 3 && label.includes(normalized)
    );
  });

  const chosen = (matching.length > 0 ? matching : pool)
    // Array.prototype.sort is stable, so equal priorities keep document order.
    .sort((left, right) => left.priority - right.priority)[0];

  // "Ramp" beats "Spend Management, Corporate Cards & ..." on ramp.com.
  const own = usable.find(
    (candidate) => label !== "" && normalizeForMatch(candidate.value) === label,
  );
  const tagline =
    matching.length === 0 && chosen.value.trim().split(/\s+/).length > 4;

  return (tagline && own ? own : chosen).value.replace(/\s+/g, " ").trim();
}
