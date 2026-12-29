import "server-only";

import { isDemo } from "@/lib/demo/mode";
import { takeDemoSearch } from "@/lib/demo/search-meter";
import { env } from "@/lib/env";
import { parseLinkedInUrl } from "@/lib/import/linkedin";
import { formatLinkedInLocation } from "@/lib/import/profile";
import { ProviderError } from "@/lib/providers/http";

import { isRecord, wondevRequest } from "./wondev-api";

/*
 * won.dev's company record for a website domain or a LinkedIn page: name,
 * industry, headcount, headquarters and LinkedIn page. A company that is not
 * found is free.
 */

export interface CompanyData {
  name: string | null;
  domain: string | null;
  industry: string | null;
  size: string | null;
  location: string | null;
  linkedin_url: string | null;
}

/** A company is asked for by its website domain or its LinkedIn page. */
export type CompanyKey = { domain: string } | { linkedin_url: string };

const TIMEOUT_MS = 30_000;

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  return clean === "" || clean.length > max ? null : clean;
}

function bareHost(value: unknown): string | null {
  const raw = text(value, 500);
  if (raw === null) return null;
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** "5001-10000" as "5,001-10,000"; other words are no size. */
function sizeBand(value: unknown): string | null {
  const band = text(value, 100);
  if (band === null || !/^\d+(-\d+|\+)$/.test(band)) return null;
  return band.replace(/\d+/g, (digits) => Number(digits).toLocaleString("en-US"));
}

function companyPage(link: string | null): string | null {
  const page = link === null ? null : parseLinkedInUrl(link, "company");
  return page?.kind === "company" ? page.url : null;
}

/** A headquarters without its street line and postcode. */
function withoutStreet(value: string | undefined): string | undefined {
  return value
    ?.split(",")
    .filter((part) => !/^\s*(\d|(suite|floor|unit)\b)/i.test(part))
    .map((part) => part.replace(/\s\S*\d\S*/g, "").trim())
    .join(", ");
}

/** Null unless the answer is about the company asked for. */
export function parseCompanyData(
  body: unknown,
  key: CompanyKey,
): CompanyData | null {
  if (!isRecord(body) || !isRecord(body.data)) return null;
  const data = body.data.company;
  if (!isRecord(data)) return null;
  const domain = bareHost(data.domain);
  const page = companyPage(text(data.linkedin_url, 500));
  if ("domain" in key) {
    if (domain === null || domain !== bareHost(key.domain)) return null;
  } else if (
    page !== null &&
    page.toLowerCase() !== companyPage(key.linkedin_url)?.toLowerCase()
  ) {
    return null;
  }

  return {
    name: text(data.name, 200),
    domain,
    industry: text(data.industry, 100),
    size: sizeBand(data.employees),
    // "New York United States" names the city; the country is left off.
    location: formatLinkedInLocation(
      withoutStreet(
        text(data.location, 200)?.replace(/(?<!,) United States$/, ""),
      ),
    ),
    linkedin_url: page,
  };
}

/** Found companies by domain, so one add does not ask for the same one twice. */
const records = new Map<string, CompanyData>();
/** Lookups still running, so two callers at once share one. */
const asking = new Map<string, Promise<CompanyData | null>>();

async function lookUp(company: CompanyKey): Promise<CompanyData | null> {
  try {
    if (isDemo()) await takeDemoSearch();
    const response = await wondevRequest({
      path: "/enrich/companies/find",
      body: { ...company },
      timeoutMs: TIMEOUT_MS,
      found: (body) => parseCompanyData(body, company) !== null,
    });
    const data = parseCompanyData(response, company);
    if (data?.domain && "domain" in company) {
      if (records.size >= 200) records.clear();
      records.set(data.domain, data);
    }
    return data;
  } catch (error) {
    console.error(
      "company data lookup failed:",
      error instanceof ProviderError ? error.kind : "unknown_error",
    );
    return null;
  }
}

/** The finder's record of this company, or null. Never throws. */
export async function findCompanyData(
  company: CompanyKey,
): Promise<CompanyData | null> {
  if (env.wondevApiKey() === null) return null;
  const domain = "domain" in company ? company.domain : null;
  const held = domain === null ? undefined : records.get(domain);
  if (held !== undefined) return held;

  const key = JSON.stringify(company);
  // The demo counts each caller's lookup against that visitor, so none is shared.
  const running = isDemo() ? undefined : asking.get(key);
  if (running !== undefined) return running;
  const started = lookUp(company).finally(() => asking.delete(key));
  asking.set(key, started);
  return started;
}
