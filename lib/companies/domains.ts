import { PUBLIC_MAIL_DOMAINS } from "@/lib/autofill/prompts";
import { emailDomain } from "@/lib/email/domain";

/** A work address's domain; null for a public mail provider. */
export function employerDomain(email: string | null): string | null {
  const domain = emailDomain(email);
  if (domain === null || PUBLIC_MAIL_DOMAINS.has(domain)) return null;
  return domain;
}

/** The host of a stored website URL, without `www.`. */
export function websiteDomain(website: string | null): string | null {
  if (website === null || website.trim() === "") return null;
  try {
    const host = new URL(website).hostname.toLowerCase();
    return host.replace(/^www\./, "");
  } catch {
    const bare = website
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split(/[/?#]/)[0];
    return bare === "" ? null : bare;
  }
}
