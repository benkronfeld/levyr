/** Pure normalization for Finder inputs. Client-safe. */

const DOMAIN_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
const IPV4_PATTERN = /^(?:\d{1,3}\.){3}\d{1,3}$/;

/**
 * Normalizes a company domain: trims, lowercases, strips a scheme, `www.`, a
 * path/query/hash, and a trailing dot. Returns null when it is not a dotted
 * hostname (finder vendors reject IPs and bare names).
 */
export function normalizeDomain(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "" || trimmed.length > 253) return null;

  let candidate = trimmed.replace(/^\/+/, "");

  const scheme = candidate.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (scheme !== null) {
    if (scheme[1].toLowerCase() !== "http" && scheme[1].toLowerCase() !== "https") {
      return null;
    }
    try {
      candidate = new URL(candidate).hostname;
    } catch {
      return null;
    }
  } else {
    const cut = candidate.search(/[/?#]/);
    if (cut >= 0) candidate = candidate.slice(0, cut);
  }

  candidate = candidate.replace(/^www\./, "").replace(/\.$/, "");
  if (candidate === "" || IPV4_PATTERN.test(candidate)) return null;
  if (!DOMAIN_PATTERN.test(candidate)) return null;
  return candidate;
}

/** Collapses whitespace and trims, so equivalent names share one cache key. */
export function normalizeFullName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** Builds a prompt-friendly query for the bio search. */
export function bioSearchQuery(fullName: string, domain: string): string {
  return `"${fullName}" ${domain}`;
}
