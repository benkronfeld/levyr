import "server-only";

import { fallbackCompanyLogoUrl, isSafeLogoSiteUrl } from "@/lib/companies/logo";
import { renderLogo } from "@/lib/companies/logo-image";
import { logoKey } from "@/lib/companies/logo-key";
import { fetchCompanyLogoUrl } from "@/lib/companies/logo-service";
import {
  pickOfficialSite,
  websiteMatchesName,
} from "@/lib/companies/official-site";
import { readBytesCapped, safeFetch } from "@/lib/companies/safe-fetch";
import { VERIFIED_LOGOS } from "@/lib/companies/verified-logos";
import type { CompanyLogo, CompanyLogos } from "@/lib/companies/types";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { withUsageFeature } from "@/lib/usage/context";

const IMAGE_TIMEOUT_MS = 4_000;
const MAX_IMAGE_BYTES = 1024 * 1024;
/** Matches `company_logos_logo_data_valid`. */
const MAX_DATA_URL_LENGTH = 100_000;
/** A lookup that found nothing is tried again after this long. */
const MISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Sooner when the site is known, as it may only have been slow. */
const SITE_MISS_TTL_MS = 24 * 60 * 60 * 1000;
/** A date this far ahead marks a logo, or a blank, chosen by hand. */
const BY_HAND = "2100-01-01T00:00:00.000Z";
const READ_BATCH = 100;
const COLUMNS = "name_key,website,logo_url,logo_data,background,checked_at";

interface Stored {
  name_key: string;
  website: string | null;
  logo_url: string | null;
  logo_data: string | null;
  background: CompanyLogo["background"];
  checked_at: string;
}

/** Stands in for the table when it cannot be reached; per server instance. */
const memory = new Map<string, Stored>();

async function readRows(keys: readonly string[]): Promise<Map<string, Stored>> {
  const rows = new Map<string, Stored>();
  for (const key of keys) {
    const held = memory.get(key);
    if (held !== undefined) rows.set(key, held);
  }

  try {
    for (let from = 0; from < keys.length; from += READ_BATCH) {
      const { data, error } = await supabaseAdmin()
        .from("company_logos")
        .select(COLUMNS)
        .in("name_key", keys.slice(from, from + READ_BATCH));
      if (error) break;
      for (const row of (data ?? []) as unknown as Stored[]) {
        rows.set(row.name_key, row);
      }
    }
  } catch {
    // Memory is all there is.
  }
  return rows;
}

async function write(row: Stored): Promise<void> {
  memory.set(row.name_key, row);
  try {
    const { error } = await supabaseAdmin()
      .from("company_logos")
      .upsert(row, { onConflict: "name_key" });
    if (error) console.error("company logo write failed:", error.code);
  } catch {
    console.error("company logo write failed");
  }
}

function sameHost(a: string, b: string | null): boolean {
  try {
    return b !== null && new URL(a).hostname === new URL(b).hostname;
  } catch {
    return false;
  }
}

/** False when the company's own website has changed, or a miss has aged out. */
function isCurrent(row: Stored, own: string | null): boolean {
  if (own !== null && !sameHost(own, row.website)) return false;
  return (
    row.logo_data !== null ||
    Date.now() - Date.parse(row.checked_at) <
      (row.website === null ? MISS_TTL_MS : SITE_MISS_TTL_MS)
  );
}

function toLogo(row: Stored): CompanyLogo {
  return { src: row.logo_data, background: row.background };
}

/**
 * The stored logos for these companies, in one read, for a page to render.
 * `website` is a saved company's own, or null. Names never looked up are left
 * out. Never throws: a page must load without its logos.
 */
export async function readStoredLogos(
  companies: readonly { name: string; website: string | null }[],
): Promise<CompanyLogos> {
  const own = new Map<string, string | null>();
  for (const { name, website } of companies) {
    const key = logoKey(name);
    if (key !== "") own.set(key, own.get(key) ?? (website || null));
  }

  const rows = await readRows([...own.keys()]);
  const logos: CompanyLogos = {};
  for (const [key, row] of rows) {
    if (isCurrent(row, own.get(key) ?? null)) logos[key] = toLogo(row);
  }
  return logos;
}

/** The image's bytes, or null when the address does not answer with one. */
async function fetchImage(url: string): Promise<Uint8Array | null> {
  try {
    const result = await safeFetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
    });
    if (result === null) return null;
    const { response } = result;
    // Google answers an unknown domain with a generic globe and a 404.
    if (
      !response.ok ||
      !(response.headers.get("content-type") ?? "").startsWith("image/") ||
      Number(response.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES
    ) {
      await response.body?.cancel();
      return null;
    }
    return await readBytesCapped(response, MAX_IMAGE_BYTES);
  } catch {
    return null;
  }
}

/**
 * The site's declared icon, else Google's favicon service (which also covers
 * sites that block the server), else the conventional favicon.
 */
export async function logoForSite(
  website: string,
): Promise<{ url: string; data: string; background: CompanyLogo["background"] } | null> {
  if (!isSafeLogoSiteUrl(website)) return null;
  const domain = new URL(website).hostname;
  const verified = VERIFIED_LOGOS[domain.toLowerCase().replace(/^www\./, "")];
  if (verified !== undefined) return verified;

  const candidates = [
    () => fetchCompanyLogoUrl(website),
    async () =>
      `https://www.google.com/s2/favicons?sz=128&domain=${encodeURIComponent(domain)}`,
    async () => fallbackCompanyLogoUrl(website),
  ];
  for (const candidate of candidates) {
    const url = await candidate();
    if (url === null) continue;
    const bytes = await fetchImage(url);
    if (bytes === null) continue;
    const logo = await renderLogo(bytes);
    if (logo !== null && logo.dataUrl.length <= MAX_DATA_URL_LENGTH) {
      return { url, data: logo.dataUrl, background: logo.background };
    }
  }
  return null;
}

const NO_LOGO: CompanyLogo = { src: null, background: null };

/**
 * The logo for a company name, found once and then stored. A `saved` company's
 * website is trusted. Otherwise `website` is only a guess from an email, used
 * when it matches the name; an unsure result stores no logo.
 */
export async function lookupCompanyLogo(input: {
  name: string;
  website: string | null;
  saved: boolean;
  /** Finds the logo again, unless the stored one was chosen by hand. */
  force?: boolean;
  /** Looks again when the stored result is a miss that was not set by hand. */
  retryMiss?: boolean;
}): Promise<CompanyLogo> {
  const key = logoKey(input.name);
  if (key === "") return NO_LOGO;

  const own = input.saved && input.website ? input.website : null;
  const stored = (await readRows([key])).get(key);
  const retry =
    input.retryMiss === true &&
    stored !== undefined &&
    stored.logo_data === null;
  const byHand =
    stored !== undefined && Date.parse(stored.checked_at) >= Date.parse(BY_HAND);
  if (
    stored !== undefined &&
    isCurrent(stored, own) &&
    (byHand || (!input.force && !retry))
  ) {
    return toLogo(stored);
  }

  let website = own;
  if (
    website === null &&
    input.website !== null &&
    websiteMatchesName(input.name, input.website)
  ) {
    website = input.website;
  }
  if (website === null) {
    // A saved company with no website was not certain enough to get one.
    if (input.saved || !isTavilyConfigured()) return NO_LOGO;
    try {
      const { results } = await withUsageFeature("company_logo", () =>
        searchTavily({ query: `${input.name} official website`, maxResults: 8 }),
      );
      website = pickOfficialSite(input.name, results);
    } catch (error) {
      // Not stored, so a later view tries again.
      console.error(
        "company logo search failed:",
        error instanceof Error ? error.name : "unknown_error",
      );
      return NO_LOGO;
    }
  }

  const logo = website === null ? null : await logoForSite(website);
  const row: Stored = {
    name_key: key,
    website,
    logo_url: logo !== null && logo.url.length <= 500 ? logo.url : null,
    logo_data: logo?.data ?? null,
    background: logo?.background ?? null,
    checked_at: new Date().toISOString(),
  };
  await write(row);
  return toLogo(row);
}

/**
 * Stores a logo chosen by hand, or re-renders a stored one. A null address
 * keeps initials for good. False when the image cannot be used.
 */
export async function storeLogo(
  name: string,
  website: string | null,
  url: string | null,
): Promise<boolean> {
  const key = logoKey(name);
  if (key === "") return false;

  const bytes = url === null ? null : await fetchImage(url);
  const logo = bytes === null ? null : await renderLogo(bytes);
  if (url !== null && (logo === null || logo.dataUrl.length > MAX_DATA_URL_LENGTH)) {
    return false;
  }
  await write({
    name_key: key,
    website,
    logo_url: url !== null && url.length <= 500 ? url : null,
    logo_data: logo?.dataUrl ?? null,
    background: logo?.background ?? null,
    checked_at: BY_HAND,
  });
  return true;
}

/** Stores that a name has no logo, replacing one found by a looser guess. */
export async function clearStoredLogo(name: string): Promise<void> {
  const key = logoKey(name);
  if (key === "") return;
  const held = (await readRows([key])).get(key);
  if (held !== undefined && Date.parse(held.checked_at) >= Date.parse(BY_HAND)) {
    return;
  }
  await write({
    name_key: key,
    website: null,
    logo_url: null,
    logo_data: null,
    background: null,
    checked_at: new Date().toISOString(),
  });
}
