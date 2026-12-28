import { normalizeOptionalHttpUrl } from "@/lib/validation/url";

export type LinkedInExpected = "profile" | "company";

export type LinkedInUrlKind =
  | "profile"
  | "company"
  | "wrong_kind"
  | "not_linkedin"
  | "invalid";

export interface ParsedLinkedInUrl {
  kind: LinkedInUrlKind;
  /** The canonical URL when the input was a usable LinkedIn URL. */
  url: string | null;
}

// `URL` percent-encodes accented letters as bytes 80-FF. Encoded ASCII, such as
// a space, is still not part of a slug, except the punctuation company names
// carry, such as "&" in "nardello-%26-co-".
const SLUG_PATTERN =
  /^(?:[A-Za-z0-9._~-]|%(?:2[6-9Cc]|[89A-Fa-f][0-9A-Fa-f]))+$/;

function isLinkedInHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "linkedin.com" || host.endsWith(".linkedin.com");
}

/**
 * Classifies a pasted LinkedIn URL without ever fetching it. A profile URL is
 * `/in/<slug>`; a company URL is `/company/<slug>`. Other LinkedIn sections
 * count as the wrong kind; other hosts are not LinkedIn.
 */
export function parseLinkedInUrl(
  raw: string,
  expected: LinkedInExpected,
): ParsedLinkedInUrl {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed.length > 500) {
    return { kind: "invalid", url: null };
  }

  const normalized = normalizeOptionalHttpUrl(trimmed);
  if (normalized === null) return { kind: "invalid", url: null };

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return { kind: "invalid", url: null };
  }

  if (!isLinkedInHost(parsed.hostname)) {
    return { kind: "not_linkedin", url: null };
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  const section = segments[0]?.toLowerCase();
  const slug = segments[1];

  if (section !== "in" && section !== "company") {
    return { kind: "wrong_kind", url: null };
  }
  if (slug === undefined || !SLUG_PATTERN.test(slug) || slug.length > 200) {
    return { kind: "invalid", url: null };
  }

  const url = `https://www.linkedin.com/${section}/${slug}`;
  const kind: "profile" | "company" = section === "in" ? "profile" : "company";

  if (kind !== expected) return { kind: "wrong_kind", url };
  return { kind, url };
}
