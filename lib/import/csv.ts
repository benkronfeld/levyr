/**
 * CSV parsing, column descriptors, and shared import shapes for the bulk CSV
 * import. Client-safe: the upload dialog and the server-side service both
 * import this module, so it must never import `server-only`.
 */

/** At most this many data rows are imported in one file. */
export const MAX_IMPORT_ROWS = 1000;

/** The uploaded file may not exceed 2 MB. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/** A CSV file that cannot be parsed into rows. */
export class CsvParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CsvParseError";
  }
}

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

/**
 * RFC 4180 CSV parser. Handles a UTF-8 BOM, CRLF/CR/LF line endings, quoted
 * fields with commas or newlines, and doubled quotes (`""`). Empty cells are
 * preserved. A completely empty trailing line is ignored.
 */
export function parseCsv(text: string): ParsedCsv {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records: string[][] = [];

  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let index = 0;

  while (index < source.length) {
    const char = source[index];

    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          // An escaped quote inside a quoted field.
          field += '"';
          index += 2;
        } else {
          inQuotes = false;
          index += 1;
        }
      } else {
        field += char;
        index += 1;
      }
      continue;
    }

    // A quote only opens a quoted field at its start; elsewhere it is literal.
    if (char === '"' && field === "") {
      inQuotes = true;
      index += 1;
      continue;
    }

    if (char === ",") {
      row.push(field);
      field = "";
      index += 1;
      continue;
    }

    if (char === "\r" || char === "\n") {
      row.push(field);
      records.push(row);
      row = [];
      field = "";
      // Consume CRLF as one line ending.
      if (char === "\r" && source[index + 1] === "\n") index += 2;
      else index += 1;
      continue;
    }

    field += char;
    index += 1;
  }

  if (inQuotes) {
    throw new CsvParseError("A quoted value is missing its closing quote.");
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    records.push(row);
  }

  // A blank line at the end of the file is not a data row.
  while (
    records.length > 0 &&
    records[records.length - 1].length === 1 &&
    records[records.length - 1][0] === ""
  ) {
    records.pop();
  }

  const [headerRow = [], ...dataRows] = records;
  return { headers: headerRow, rows: dataRows };
}

export type CsvKind = "leads" | "companies";

export interface CsvField {
  key: string;
  label: string;
  required: boolean;
  aliases: readonly string[];
}

export const LEAD_CSV_FIELDS: readonly CsvField[] = [
  {
    key: "full_name",
    label: "Full name",
    required: true,
    aliases: ["full name", "name", "person", "contact"],
  },
  {
    key: "email",
    label: "Email",
    required: false,
    aliases: ["email", "email address", "e-mail"],
  },
  {
    key: "linkedin_url",
    label: "LinkedIn",
    required: false,
    aliases: ["linkedin", "linkedin url", "linkedin profile", "profile url"],
  },
  {
    key: "company",
    label: "Company",
    required: false,
    aliases: ["company", "company name", "organization", "employer"],
  },
  {
    key: "job_title",
    label: "Job title",
    required: false,
    aliases: ["job title", "title", "position", "role"],
  },
  {
    key: "location",
    label: "Location",
    required: false,
    aliases: ["location", "city", "city state", "based in", "address"],
  },
  {
    key: "phone",
    label: "Phone number",
    required: false,
    aliases: ["phone", "phone number", "mobile", "cell", "telephone"],
  },
];

export const COMPANY_CSV_FIELDS: readonly CsvField[] = [
  {
    key: "name",
    label: "Name",
    required: true,
    aliases: ["company name", "name", "company"],
  },
  {
    key: "website",
    label: "Website",
    required: false,
    aliases: ["website", "url", "site", "web site", "domain", "company website"],
  },
  {
    key: "location",
    label: "Location",
    required: false,
    aliases: ["location", "city", "headquarters", "hq", "address"],
  },
  {
    key: "industry",
    label: "Industry",
    required: false,
    aliases: ["industry", "sector", "vertical"],
  },
  {
    key: "size",
    label: "Size",
    required: false,
    aliases: ["size", "company size", "employees", "headcount"],
  },
  {
    key: "linkedin_url",
    label: "LinkedIn",
    required: false,
    aliases: [
      "linkedin",
      "linkedin url",
      "linkedin page",
      "company linkedin",
      "company linkedin url",
    ],
  },
  {
    key: "tags",
    label: "Tags",
    required: false,
    aliases: ["tags", "custom tags", "tag"],
  },
];

export function csvFields(kind: CsvKind): readonly CsvField[] {
  return kind === "leads" ? LEAD_CSV_FIELDS : COMPANY_CSV_FIELDS;
}

/**
 * Header keys are compared without case, whitespace, or punctuation, so
 * `Full Name`, `full_name`, and `fullname` all match the same alias.
 */
function headerKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Picks the best column for each Levyr field. The first unmapped field whose
 * alias matches a header wins, and each header index maps to at most one field.
 * Unmatched fields are null.
 */
export function suggestCsvMapping(
  headers: readonly string[],
  kind: CsvKind,
): Record<string, number | null> {
  const fields = csvFields(kind);
  const keys = headers.map(headerKey);
  const mapping: Record<string, number | null> = {};

  for (const field of fields) mapping[field.key] = null;

  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (key === "") continue;

    for (const field of fields) {
      if (mapping[field.key] !== null) continue;
      if (field.aliases.some((alias) => headerKey(alias) === key)) {
        mapping[field.key] = index;
        break;
      }
    }
  }

  return mapping;
}

/** One skipped or failed row. `row` is the 1-based file row (header is 1). */
export interface CsvImportError {
  row: number;
  message: string;
}

export interface CsvImportSummary {
  list_id: string;
  imported: number;
  skipped: number;
  failed: number;
  errors: CsvImportError[];
  /** Records created, so the browser can generate their bios. */
  created_ids?: string[];
}
