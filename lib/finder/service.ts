import "server-only";

import { isDemo } from "@/lib/demo/mode";

import {
  findFoundEmail,
  insertFoundEmail,
  type FoundEmailRow,
} from "@/lib/supabase/found-emails";

import { remainingMs, requestMisses } from "./deadline";
import { emailFinderProvider } from "./provider";
import {
  isDisplayableStatus,
  type EmailFinderInput,
  type EmailFinderResult,
  type FinderStatus,
} from "./types";

/** Kept back from the finder for the research and the save that follow. */
const RESERVE_MS = 70_000;
/** With less than this, a lookup would not finish. */
const MIN_LOOKUP_MS = 10_000;

/** A raw email answer, used by import and add where display rules vary. */
export interface EmailLookup {
  email: string | null;
  status: FinderStatus;
  domain: string | null;
  position?: string | null;
  company?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
}

function rawFromRow(row: FoundEmailRow): EmailLookup {
  return {
    email: row.email,
    status: row.hunter_status ?? "unknown",
    domain: row.domain,
    position: null,
    company: null,
  };
}

/** True when the lookup's status may be shown and used as a real address. */
export function hasDisplayableEmail(
  lookup: EmailLookup,
): lookup is EmailLookup & { email: string } {
  return isDisplayableStatus(lookup.status) && lookup.email !== null;
}

/**
 * Looks up an email through the provider, reusing the cache when a name and
 * domain are both known. Caching is best-effort here: a cache write must not
 * fail an import or add.
 *
 * A LinkedIn profile URL is the precise identity the vendor accepts, so a
 * lookup that has one never consults the name+domain cache: with a common name
 * (Sway, Blue, Tiger) a cached row for the same name at that domain can belong
 * to a namesake at a different company. It is not stored under the domain key
 * for the same reason.
 */
export async function lookupEmailCached(
  input: EmailFinderInput,
): Promise<EmailLookup> {
  // The demo never calls the finder and has no cache to read.
  if (isDemo()) throw new Error("no finder on the demo");

  const fullName = input.fullName;
  const domain = input.domain ?? null;
  const hasHandle =
    input.linkedinHandle != null && input.linkedinHandle !== "";
  const cacheable = fullName !== null && domain !== null && !hasHandle;
  const provider = emailFinderProvider();

  if (cacheable) {
    const cached = await findFoundEmail(fullName, domain, provider.name);
    // "Not found" is free to ask again, so only an address is reused.
    if (cached !== null && cached.email !== null) return rawFromRow(cached);
  }

  const nothing: EmailLookup = { email: null, status: "unknown", domain };
  const misses = requestMisses();
  const key = `${fullName}|${domain}|${input.linkedinHandle ?? ""}`;
  if (misses?.has(key)) return nothing;

  const available = remainingMs() - RESERVE_MS;
  if (available < MIN_LOOKUP_MS) return nothing;

  let result: EmailFinderResult;
  try {
    result = await provider.find(
      Number.isFinite(available)
        ? { ...input, timeoutMs: Math.min(150_000, available) }
        : input,
    );
  } catch (error) {
    misses?.add(key);
    throw error;
  }
  if (result.email === null) misses?.add(key);

  if (cacheable && result.email !== null) {
    try {
      await insertFoundEmail({
        full_name: fullName,
        domain,
        email: result.email,
        hunter_status: result.status,
        provider: provider.name,
      });
    } catch (error) {
      // The lookup still succeeded; a cache write is not worth failing it.
      console.error(
        "lookupEmailCached cache write failed:",
        error instanceof Error ? error.name : "unknown error",
      );
    }
  }

  return result;
}
