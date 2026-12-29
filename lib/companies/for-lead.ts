/**
 * The company behind a person's free-text company name, for the People table's
 * company card. Pure and client-safe.
 */

import { PUBLIC_MAIL_DOMAINS } from "@/lib/autofill/prompts";
import { normalizeCompanyName } from "@/lib/profile/match";

import type { CompanyRow } from "./types";

/** The saved company whose name matches, if any. */
export function findCompanyByName(
  companies: readonly CompanyRow[],
  name: string,
): CompanyRow | null {
  const wanted = normalizeCompanyName(name);
  if (wanted === "") return null;

  return (
    companies.find((row) => normalizeCompanyName(row.name) === wanted) ?? null
  );
}

/** A website guessed from a work address; personal and school domains never. */
function websiteFromEmail(email: string | null): string | null {
  const domain = email?.split("@")[1]?.trim().toLowerCase() ?? "";
  if (domain === "" || PUBLIC_MAIL_DOMAINS.has(domain)) return null;
  if (/\.edu(\.[a-z]{2})?$/.test(domain)) return null;
  return `https://${domain}`;
}

/**
 * A stand-in for a company that is not saved in Companies. It has an empty id,
 * and nothing about it is stored.
 */
export function unsavedCompany(name: string, email: string | null): CompanyRow {
  return {
    id: "",
    name: name.trim(),
    website: websiteFromEmail(email),
    location: null,
    industry: null,
    size: null,
    linkedin_url: null,
    priority: null,
    created_at: "",
    logo_url: null,
    bio: null,
    tags: [],
    list_ids: [],
  };
}
