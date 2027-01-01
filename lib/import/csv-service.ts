import "server-only";

import type { ZodError } from "zod";

import { companyCreateSchema } from "@/lib/companies/schema";
import { normalizeCompanySize } from "@/lib/companies/size-bands";
import { tagNameKey } from "@/lib/companies/tags";
import { parseLinkedInUrl } from "@/lib/import/linkedin";
import type {
  CsvImportError,
  CsvImportSummary,
  CsvKind,
} from "@/lib/import/csv";
import { leadCreateSchema } from "@/lib/leads/schema";
import { cityOnly } from "@/lib/location/city";
import { completeLocation } from "@/lib/location/complete";
import { addCompanyTag, createCompany } from "@/lib/supabase/companies";
import { createLead } from "@/lib/supabase/leads";
import { getList } from "@/lib/supabase/lists";
import { DataError } from "@/lib/supabase/pg-errors";
import { createOrGetTag } from "@/lib/supabase/tags";

export interface CsvImportInput {
  kind: CsvKind;
  listId: string;
  headers: string[];
  rows: string[][];
  mapping: Record<string, number | null>;
}

const MAX_TAGS_PER_COMPANY = 10;
const MAX_ERRORS = 20;
const CONCURRENCY = 5;
/** No new city lookup starts after this, so the rows still finish in time. */
const CITY_LOOKUP_MS = 45_000;

type LocateCity = (
  location: string | null,
  context: string | null,
) => Promise<string | null>;

/**
 * Completes lone cities for one import: one lookup per distinct city, and none
 * once the time is used. A city not looked up stays as typed.
 */
function cityLocator(): LocateCity {
  const deadline = Date.now() + CITY_LOOKUP_MS;
  const found = new Map<string, Promise<string | null>>();

  return async (location, context) => {
    const city = cityOnly(location);
    if (city === null) return location;

    const key = city.toLowerCase();
    let lookup = found.get(key);
    if (lookup === undefined) {
      if (Date.now() >= deadline) return location;
      lookup = completeLocation(location, { context, unresolved: "keep" });
      found.set(key, lookup);
    }
    return lookup;
  };
}

type RowOutcome =
  | { status: "imported"; id: string }
  | { status: "skipped"; message: string }
  | { status: "failed"; message: string };

/** The normalized email a row will claim, before schema validation. */
function rawEmailKey(
  row: readonly string[],
  index: number | null | undefined,
): string | null {
  const value = cellAt(row, index);
  return value === null ? null : value.toLowerCase();
}

/** Reads a mapped cell, trimmed; an empty or missing cell is null. */
function cellAt(
  row: readonly string[],
  index: number | null | undefined,
): string | null {
  if (index === null || index === undefined) return null;
  if (!Number.isInteger(index) || index < 0 || index >= row.length) return null;
  const value = row[index];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function firstIssueMessage(error: ZodError): string {
  return error.issues[0]?.message ?? "Could not import this row";
}

/** A short row message that never includes a cell value. */
function rowFailureMessage(error: unknown): string {
  if (error instanceof DataError) {
    switch (error.code) {
      case "duplicate_email":
        return "Duplicate email";
      case "invalid_list":
        return "Invalid list";
      case "list_not_found":
        return "List not found";
      default:
        return "Could not import this row";
    }
  }
  return "Could not import this row";
}

/** Logs only an error name or code — never a name, email, or cell value. */
function errorLabel(error: unknown): string {
  if (error instanceof DataError) return `DataError:${error.code}`;
  if (error instanceof Error) return error.name;
  return "unknown_error";
}

function logFailure(operation: string, error: unknown): void {
  console.error(`CSV import ${operation} failed:`, errorLabel(error));
}

/** Splits typed tags, trimming and de-duping case-insensitively. */
function splitTagNames(raw: string | null, separator: string): string[] {
  if (raw === null) return [];

  const names: string[] = [];
  const seen = new Set<string>();

  for (const part of raw.split(separator)) {
    const name = part.trim();
    if (name === "") continue;

    const key = tagNameKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
    if (names.length >= MAX_TAGS_PER_COMPANY) break;
  }

  return names;
}

/**
 * Creates and applies each tag best-effort: a tag failure is logged by name and
 * never fails the company row. A CSV cell separates tags with `;`, the Add
 * company form with `,`.
 */
export async function applyCompanyTags(
  companyId: string,
  raw: string | null,
  separator: ";" | "," = ";",
): Promise<void> {
  for (const name of splitTagNames(raw, separator)) {
    try {
      const { tag } = await createOrGetTag(name);
      await addCompanyTag(companyId, tag.id);
    } catch (error) {
      logFailure("company tag", error);
    }
  }
}

async function importLeadRow(
  input: CsvImportInput,
  row: readonly string[],
  /** Emails already claimed by an earlier row in this file. */
  seenEmails: Set<string>,
  locate: LocateCity,
): Promise<RowOutcome> {
  // A link that is not a profile is dropped rather than failing the person.
  const linkedin = cellAt(row, input.mapping.linkedin_url);
  const isProfile =
    linkedin !== null && parseLinkedInUrl(linkedin, "profile").kind === "profile";
  const parsed = leadCreateSchema.safeParse({
    full_name: cellAt(row, input.mapping.full_name) ?? "",
    email: cellAt(row, input.mapping.email),
    linkedin_url: isProfile ? linkedin : null,
    company: cellAt(row, input.mapping.company),
    job_title: cellAt(row, input.mapping.job_title),
    location: cellAt(row, input.mapping.location),
    phone: cellAt(row, input.mapping.phone),
    list_ids: [input.listId],
  });

  if (!parsed.success) {
    return { status: "failed", message: firstIssueMessage(parsed.error) };
  }

  // Claim the address before any await: the batch runs concurrently, so a
  // second row with the same email must not race the first into createLead.
  const email = parsed.data.email;
  const emailKey = email === null ? null : email.trim().toLowerCase();
  if (emailKey !== null) {
    if (seenEmails.has(emailKey)) {
      return { status: "skipped", message: "Duplicate email" };
    }
    seenEmails.add(emailKey);
  }

  try {
    // The list was validated once for the whole import; skip the per-row read.
    const location = await locate(parsed.data.location, parsed.data.company);
    const lead = await createLead(
      { ...parsed.data, location },
      { skipListCheck: true, locationResolved: true },
    );
    return { status: "imported", id: lead.id };
  } catch (error) {
    if (error instanceof DataError && error.code === "duplicate_email") {
      return { status: "skipped", message: "Duplicate email" };
    }
    // The import failed for another reason; let a later-batch duplicate try.
    if (emailKey !== null) seenEmails.delete(emailKey);
    logFailure("lead row", error);
    return { status: "failed", message: rowFailureMessage(error) };
  }
}

async function importCompanyRow(
  input: CsvImportInput,
  row: readonly string[],
  locate: LocateCity,
): Promise<RowOutcome> {
  const parsed = companyCreateSchema.safeParse({
    name: cellAt(row, input.mapping.name) ?? "",
    website: cellAt(row, input.mapping.website),
    location: cellAt(row, input.mapping.location),
    industry: cellAt(row, input.mapping.industry),
    // A cell stating no headcount is left blank, not a reason to drop the row.
    size: normalizeCompanySize(cellAt(row, input.mapping.size)),
    linkedin_url: cellAt(row, input.mapping.linkedin_url),
    list_id: input.listId,
  });

  if (!parsed.success) {
    return { status: "failed", message: firstIssueMessage(parsed.error) };
  }

  try {
    // Skip the one-off icon fetch during a bulk import; the table falls back to
    // the site's conventional favicon when `logo_url` is null.
    const location = await locate(parsed.data.location, parsed.data.name);
    const company = await createCompany(
      { ...parsed.data, location },
      { resolveLogo: false, locationResolved: true },
    );
    await applyCompanyTags(company.id, cellAt(row, input.mapping.tags));
    return { status: "imported", id: company.id };
  } catch (error) {
    logFailure("company row", error);
    return { status: "failed", message: rowFailureMessage(error) };
  }
}

/**
 * Imports parsed CSV rows into one list. Each row is validated and written on
 * its own, so one bad row never aborts the file. Duplicate emails are counted
 * as skipped (the unique constraint guarantees at most one lead per address);
 * every other per-row error is failed. Counts stay accurate even though only
 * the first 20 errors are returned.
 */
export async function importCsvRows(
  input: CsvImportInput,
): Promise<CsvImportSummary> {
  const list = await getList(input.listId);
  if (list === null) throw new DataError("list_not_found");
  if (list.type !== input.kind) throw new DataError("invalid_list");

  const outcomes: RowOutcome[] = [];
  // Emails are claimed synchronously per row, so duplicates inside one batch
  // are skipped without racing each other into createLead.
  const seenEmails = new Set<string>();
  const locate = cityLocator();

  const duplicateOutcome: RowOutcome = {
    status: "skipped",
    message: "Duplicate email",
  };

  for (let start = 0; start < input.rows.length; start += CONCURRENCY) {
    const batch = input.rows.slice(start, start + CONCURRENCY);
    // Same-email rows in one batch are chained in order. A later duplicate
    // waits for the earlier row and retries only if that row failed, so a
    // transient failure does not mislabel the address as a duplicate.
    const pendingEmails = new Map<string, Promise<RowOutcome>>();

    const results = await Promise.all(
      batch.map((row) => {
        if (input.kind !== "leads") return importCompanyRow(input, row, locate);

        const key = rawEmailKey(row, input.mapping.email);
        const previous = key === null ? undefined : pendingEmails.get(key);

        if (key === null || previous === undefined) {
          const outcome = importLeadRow(input, row, seenEmails, locate);
          if (key !== null) pendingEmails.set(key, outcome);
          return outcome;
        }

        const chained = previous.then((outcome) =>
          outcome.status === "failed"
            ? importLeadRow(input, row, seenEmails, locate)
            : duplicateOutcome,
        );
        pendingEmails.set(key, chained);
        return chained;
      }),
    );
    outcomes.push(...results);
  }

  let imported = 0;
  let skipped = 0;
  let failed = 0;
  const errors: CsvImportError[] = [];
  const createdIds: string[] = [];

  outcomes.forEach((outcome, index) => {
    if (outcome.status === "imported") {
      imported += 1;
      createdIds.push(outcome.id);
      return;
    }

    if (outcome.status === "skipped") skipped += 1;
    else failed += 1;

    if (errors.length < MAX_ERRORS) {
      // Data rows start at file row 2 because the header is row 1.
      errors.push({ row: index + 2, message: outcome.message });
    }
  });

  return {
    list_id: input.listId,
    imported,
    skipped,
    failed,
    errors,
    created_ids: createdIds,
  };
}
