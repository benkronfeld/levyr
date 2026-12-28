import "server-only";

import { isDemo } from "@/lib/demo/mode";
import { takeDemoSearch } from "@/lib/demo/search-meter";
import { env } from "@/lib/env";
import { formatLinkedInLocation } from "@/lib/import/profile";
import { parseLinkedInUrl } from "@/lib/import/linkedin";
import { ProviderError, requestJson } from "@/lib/providers/http";
import { recordUsage } from "@/lib/usage/record";

/*
 * Generect's company record for an exact website domain: one call for the size,
 * headquarters, industry and LinkedIn page. The database is asked first; the
 * live lookup, at twice the price, only for a company the database lacks. A
 * company that is not found is free.
 */

export interface CompanyData {
  domain: string | null;
  industry: string | null;
  size: string | null;
  location: string | null;
  linkedin_url: string | null;
}

const SOURCES = [
  { path: "database", credits: 1, timeoutMs: 20_000 },
  { path: "realtime", credits: 2, timeoutMs: 45_000 },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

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

/** "5001-10 000" as LinkedIn writes it, "5,001-10,000"; other words are no size. */
function sizeBand(value: unknown): string | null {
  const band = text(value, 100)?.replace(/(\d)[\s,](?=\d)/g, "$1");
  if (!band || !/^\d+(-\d+|\+)$/.test(band)) return null;
  return band.replace(/\d+/g, (digits) => Number(digits).toLocaleString("en-US"));
}

/** "City, State" in the US, "City, Country" elsewhere. */
function headquarters(data: Record<string, unknown>): string | null {
  const city = text(data.hq_city, 100);
  const region =
    data.hq_country_code === "US"
      ? text(data.hq_state, 100)
      : text(data.hq_country, 100);
  if (city !== null && region !== null) return `${city}, ${region}`;
  return formatLinkedInLocation(text(data.location, 200));
}

/** A company is asked for by its website domain or its LinkedIn page. */
export type CompanyKey = { domain: string } | { linkedin_url: string };

function companyPage(link: string | null): string | null {
  const page = link === null ? null : parseLinkedInUrl(link, "company");
  return page?.kind === "company" ? page.url : null;
}

/** Null unless the answer is about the company asked for. */
export function parseCompanyData(
  body: unknown,
  key: CompanyKey,
): CompanyData | null {
  if (!isRecord(body) || !isRecord(body.data)) return null;
  const data = body.data;
  const stated = bareHost(data.domain) ?? bareHost(data.website);
  const page = companyPage(text(data.linkedin_link, 500));
  if ("domain" in key) {
    const asked = bareHost(key.domain);
    if (
      asked === null ||
      (bareHost(data.domain) !== asked && bareHost(data.website) !== asked)
    ) {
      return null;
    }
  } else if (
    page !== null &&
    page.toLowerCase() !== companyPage(key.linkedin_url)?.toLowerCase()
  ) {
    return null;
  }

  return {
    domain: stated,
    industry: text(data.industry, 100),
    size: sizeBand(data.headcount_range),
    location: headquarters(data),
    linkedin_url: page,
  };
}

function apiKey(): string | null {
  if (isDemo()) return process.env.DEMO_GENERECT_API_KEY?.trim() || null;
  try {
    return env.generectApiKey();
  } catch {
    return null;
  }
}

/** Found companies by domain, so one add does not buy the same record twice. */
const records = new Map<string, CompanyData>();

/** The finder's record of this company, or null. Never throws. */
export async function findCompanyData(
  company: CompanyKey,
): Promise<CompanyData | null> {
  const held = "domain" in company ? records.get(company.domain) : undefined;
  if (held !== undefined) return held;
  const key = apiKey();
  if (key === null) return null;

  try {
    // One demo search covers both sources.
    if (isDemo()) await takeDemoSearch();
    for (const source of SOURCES) {
      let body: unknown;
      try {
        body = await requestJson<unknown>({
          provider: "generect",
          url: `https://api.generect.com/api/v1/enrich/${source.path}/company/`,
          method: "POST",
          headers: { authorization: `Token ${key}` },
          body: company,
          timeoutMs: source.timeoutMs,
        });
      } catch (error) {
        if (error instanceof ProviderError && error.kind === "no_result") {
          await recordUsage({ provider: "generect", outcome: "not_found" });
          continue;
        }
        await recordUsage({ provider: "generect", outcome: "error" });
        throw error;
      }
      const found = isRecord(body) && isRecord(body.data) && body.data.name;
      await recordUsage({
        provider: "generect",
        outcome: found ? "ok" : "not_found",
        credits: source.credits,
      });
      if (found) {
        const data = parseCompanyData(body, company);
        if (data?.domain) {
          if (records.size >= 200) records.clear();
          records.set(data.domain, data);
        }
        return data;
      }
    }
  } catch (error) {
    console.error(
      "company data lookup failed:",
      error instanceof ProviderError ? error.kind : "unknown_error",
    );
  }
  return null;
}
