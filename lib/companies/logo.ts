/**
 * Discovers a company's logo URL from its website HTML.
 *
 * Pure and client-safe: no network access, so the parser can be unit-tested.
 * The server-side fetcher lives in `logo-service.ts`.
 */

/** Matches the URL length accepted by `companies_logo_url_check`. */
export const MAX_LOGO_URL_LENGTH = 500;

const LINK_TAG = /<link\b[^>]*>/gi;
const ATTRIBUTE =
  /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

interface IconCandidate {
  url: string;
  /** Higher is better; see `rankIcon`. */
  score: number;
}

/** Decodes the few entities that appear in an HTML attribute's URL. */
function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&#0*38;/g, "&")
    .replace(/&#x0*26;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&#x0*27;/gi, "'");
}

function parseAttributes(tag: string): Map<string, string> {
  const attributes = new Map<string, string>();
  ATTRIBUTE.lastIndex = 0;

  let match: RegExpExecArray | null = ATTRIBUTE.exec(tag);
  while (match !== null) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    attributes.set(name, value);
    match = ATTRIBUTE.exec(tag);
  }

  return attributes;
}

/** The largest declared dimension, or 0 when none is stated. */
function declaredSize(sizes: string): number {
  let largest = 0;
  for (const part of sizes.toLowerCase().split(/\s+/)) {
    const match = /^(\d+)x(\d+)$/.exec(part);
    if (match === null) continue;
    const width = Number.parseInt(match[1], 10);
    const height = Number.parseInt(match[2], 10);
    largest = Math.max(largest, Math.min(width, height));
  }
  return largest;
}

/**
 * Ranks candidates: an apple-touch icon is usually a square logo on a solid
 * background, an SVG scales cleanly, and otherwise the largest declared size
 * wins. Keeps the ranking simple enough to reason about.
 */
function rankIcon(relTokens: readonly string[], type: string, href: string, sizes: string): number {
  const isAppleTouch = relTokens.includes("apple-touch-icon");
  const isSvg = /svg/i.test(type) || /\.svg(?:[?#]|$)/i.test(href);
  const category = isAppleTouch ? 4 : isSvg ? 3 : 2;
  return category * 1000 + Math.min(declaredSize(sizes), 999);
}

/** Resolves an icon href against the page, allowing only plain http(s) URLs. */
function resolveIconUrl(href: string, pageUrl: string): string | null {
  const value = decodeEntities(href).trim();
  if (value === "" || value.length > MAX_LOGO_URL_LENGTH) return null;

  let url: URL;
  try {
    url = new URL(value, pageUrl);
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username !== "" || url.password !== "") return null;
  if (url.hostname === "") return null;

  const resolved = url.toString();
  if (resolved.length > MAX_LOGO_URL_LENGTH) return null;
  return resolved;
}

/**
 * True when a URL is an http(s) address on a public-looking host. Used before
 * the server fetches a company website; it rejects loopback, link-local IPs,
 * and internal-looking names. It checks the name only; `safe-fetch.ts`
 * also checks what the name resolves to.
 */
export function isSafeLogoSiteUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.username !== "" || url.password !== "") return false;

  // "localhost." names the same host as "localhost".
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  if (host === "" || host === "localhost" || host.endsWith(".localhost")) {
    return false;
  }
  if (
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa")
  ) {
    return false;
  }
  if (host.startsWith("[") || host.includes(":")) return false;
  if (IPV4.test(host)) return false;

  return true;
}

/**
 * The conventional site icon a browser would try at the site root. Used as a
 * display fallback for companies recorded before logo discovery existed, or
 * whose lookup found nothing; a missing file still falls back to initials via
 * the avatar's image error handling.
 */
export function fallbackCompanyLogoUrl(website: string | null): string | null {
  if (website === null || website.trim() === "") return null;

  let url: URL;
  try {
    url = new URL(website);
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.hostname === "") return null;

  return new URL("/favicon.ico", url.origin).toString();
}

/**
 * Returns the best logo URL declared by the page, resolving relative paths
 * against the page URL. Falls back to the site's conventional `/favicon.ico`
 * when the page declares no icon; the browser's image error handling then
 * leaves the initials avatar in place if that file does not exist.
 */
export function extractCompanyLogoUrl(html: string, pageUrl: string): string | null {
  let base: URL;
  try {
    base = new URL(pageUrl);
  } catch {
    return null;
  }
  if (base.protocol !== "http:" && base.protocol !== "https:") return null;

  const candidates: IconCandidate[] = [];
  LINK_TAG.lastIndex = 0;

  let tag: RegExpExecArray | null = LINK_TAG.exec(html);
  while (tag !== null) {
    const attributes = parseAttributes(tag[0]);
    const relTokens = (attributes.get("rel") ?? "").toLowerCase().split(/\s+/);
    const isIcon =
      relTokens.includes("apple-touch-icon") ||
      relTokens.includes("shortcut") ||
      (relTokens.includes("icon") && !relTokens.includes("mask-icon"));

    if (isIcon) {
      const href = attributes.get("href") ?? "";
      const url = resolveIconUrl(href, pageUrl);
      if (url !== null) {
        candidates.push({
          url,
          score: rankIcon(
            relTokens,
            attributes.get("type") ?? "",
            href,
            attributes.get("sizes") ?? "",
          ),
        });
      }
    }

    tag = LINK_TAG.exec(html);
  }

  if (candidates.length === 0) {
    return new URL("/favicon.ico", base.origin).toString();
  }

  // Array.prototype.sort is stable, so equal scores keep document order.
  candidates.sort((left, right) => right.score - left.score);
  return candidates[0].url;
}
