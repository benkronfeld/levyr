/**
 * The Contacts and Companies search. Client-safe: the repositories, the demo
 * and the tables' as-you-type preview share it.
 *
 * A term matches any searched field by substring. A term that is exactly a
 * whole tag, priority, sending status, place, industry or size is read as that
 * and nothing else, so "Atlanta" means the location, not a company named
 * Atlanta.
 */
import type { CompanyRow } from "@/lib/companies/types";
import type { LeadRow, SendingStatus } from "@/lib/leads/types";

import { sanitizeSearchTerm } from "./search";

type Value = string | null | undefined;

interface SearchFields {
  /** What a whole term can mean, the likeliest meaning first. */
  meanings: Value[][];
  /** Fields matched by any part of their text. */
  text: Value[];
  /** Priority and status: matched from their start, three letters or more. */
  labels: Value[];
  phone?: Value;
}

const STATUS_WORDS: Record<SendingStatus, string> = {
  not_enrolled: "Not enrolled",
  active: "Active",
  replied: "Replied",
  bounced: "Bounced",
  completed: "Completed",
  stopped: "Stopped",
};

function priorityWords(priority: string | null): string[] {
  return !priority ? [] : [priority, `${priority} priority`];
}

/** "Atlanta, GA" is also "Atlanta" and "GA"; "Boston Area" is also "Boston". */
function places(location: string | null): string[] {
  if (!location) return [];
  return [location, ...location.split(",")].flatMap((part) => [
    part,
    part.replace(/\s+(metropolitan\s+)?area\s*$/i, ""),
  ]);
}

function searchRows<T>(
  rows: readonly T[],
  query: string,
  read: (row: T) => SearchFields,
): T[] {
  const term = sanitizeSearchTerm(query)?.toLowerCase();
  if (term === undefined) return [...rows];
  const clean = (value: Value) => (value ?? "").trim().toLowerCase();
  const entries = rows.map((row) => ({ row, fields: read(row) }));

  const meanings = entries[0]?.fields.meanings.length ?? 0;
  for (let index = 0; index < meanings; index += 1) {
    const exact = entries.filter(({ fields }) =>
      fields.meanings[index].some((value) => clean(value) === term),
    );
    if (exact.length > 0) return exact.map(({ row }) => row);
  }

  // A number finds a phone by its digits, however either is punctuated.
  const digits = /^[\d\s()+.-]+$/.test(term) ? term.replace(/\D/g, "") : "";

  return entries
    .filter(
      ({ fields }) =>
        fields.text.some((value) => clean(value).includes(term)) ||
        (term.length >= 3 &&
          fields.labels.some((value) => clean(value).startsWith(term))) ||
        (digits.length >= 3 &&
          (fields.phone ?? "").replace(/\D/g, "").includes(digits)),
    )
    .map(({ row }) => row);
}

export type SearchableLead = Pick<
  LeadRow,
  | "full_name"
  | "email"
  | "phone"
  | "company"
  | "job_title"
  | "location"
  | "priority"
  | "sending_status"
>;

export function searchLeads<T extends SearchableLead>(
  rows: readonly T[],
  query: string,
): T[] {
  return searchRows(rows, query, (lead) => {
    const status = STATUS_WORDS[lead.sending_status];
    return {
      meanings: [
        priorityWords(lead.priority),
        [status],
        places(lead.location),
      ],
      text: [
        lead.full_name,
        lead.email,
        lead.phone,
        lead.company,
        lead.job_title,
        lead.location,
      ],
      labels: [lead.priority, status],
      phone: lead.phone,
    };
  });
}

export type SearchableCompany = Pick<
  CompanyRow,
  "name" | "website" | "location" | "industry" | "size" | "priority"
> & { tags: readonly { name: string }[] };

export function searchCompanies<T extends SearchableCompany>(
  rows: readonly T[],
  query: string,
): T[] {
  return searchRows(rows, query, (company) => {
    const tags = company.tags.map((tag) => tag.name);
    return {
      meanings: [
        tags,
        priorityWords(company.priority),
        places(company.location),
        [company.industry],
        [company.size],
      ],
      text: [
        company.name,
        company.website,
        company.location,
        company.industry,
        company.size,
        ...tags,
      ],
      labels: [company.priority],
    };
  });
}

/**
 * The rows to show before the server answers: those on screen that match what
 * has been typed since the last search. Kept whole when none do, so the table
 * never flashes empty.
 */
export function previewRows<T>(
  rows: readonly T[],
  searched: string,
  typed: string,
  search: (rows: readonly T[], query: string) => T[],
): readonly T[] {
  const term = sanitizeSearchTerm(typed) ?? "";
  if (term === searched || !term.startsWith(searched)) return rows;
  const found = search(rows, term);
  return found.length > 0 ? found : rows;
}
