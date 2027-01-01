import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json } from "@/lib/api/responses";
import { scheduleCompanyEnsure } from "@/lib/companies/schedule";
import {
  CsvParseError,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  csvFields,
  parseCsv,
} from "@/lib/import/csv";
import { importCsvRows } from "@/lib/import/csv-service";
import { DataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const ACCEPTED_TYPES = new Set([
  "text/csv",
  "text/plain",
  "application/vnd.ms-excel",
]);

const importMetaSchema = z.object({
  kind: z.enum(["leads", "companies"]),
  list_id: z.uuid("Choose a valid list."),
  mapping: z.record(
    z.string(),
    z.number().int("Column indexes must be whole numbers.").min(0).nullable(),
  ),
});

const INVALID_REQUEST = "Send the CSV file and import settings.";

function logFailure(error: unknown): void {
  console.error(
    "POST /api/import/csv failed:",
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** Fills the companies a file names, as far as one request's time allows. */
function scheduleImportedCompanies(
  kind: "leads" | "companies",
  mapping: Record<string, number | null>,
  rows: readonly (readonly string[])[],
): void {
  const index = mapping[kind === "leads" ? "company" : "name"];
  if (typeof index !== "number") return;
  const names = rows.map((row) => (row[index] ?? "").trim());
  scheduleCompanyEnsure([...new Set(names.filter((name) => name !== ""))]);
}

/** Imports a CSV file into a leads or companies list. */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return apiError("invalid_request", 400, { message: INVALID_REQUEST });
  }

  const file = form.get("file");
  const kindValue = form.get("kind");
  const listIdValue = form.get("list_id");
  const mappingValue = form.get("mapping");

  if (
    !(file instanceof File) ||
    typeof kindValue !== "string" ||
    typeof listIdValue !== "string" ||
    typeof mappingValue !== "string"
  ) {
    return apiError("invalid_request", 400, { message: INVALID_REQUEST });
  }

  // Accept a .csv filename, or one of the common CSV MIME types when the
  // browser reports no usable extension.
  if (
    !file.name.toLowerCase().endsWith(".csv") &&
    !ACCEPTED_TYPES.has(file.type.toLowerCase())
  ) {
    return apiError("invalid_request", 400, {
      message: "Upload a .csv file.",
    });
  }

  if (file.size > MAX_IMPORT_BYTES) {
    return apiError("csv_too_large", 413, {
      message: "Files must be 2 MB or smaller.",
    });
  }

  if (file.size === 0) {
    return apiError("csv_empty", 422, { message: "That file is empty." });
  }

  let mappingJson: unknown;
  try {
    mappingJson = JSON.parse(mappingValue) as unknown;
  } catch {
    return apiError("invalid_request", 400, {
      message: "Check the import settings and try again.",
    });
  }

  const meta = importMetaSchema.safeParse({
    kind: kindValue,
    list_id: listIdValue,
    mapping: mappingJson,
  });

  if (!meta.success) {
    return apiError("invalid_request", 400, {
      message: "Check the import settings and try again.",
      field_errors: fieldErrors(meta.error),
    });
  }

  const missingRequired = csvFields(meta.data.kind).some(
    (field) =>
      field.required &&
      (meta.data.mapping[field.key] === null ||
        meta.data.mapping[field.key] === undefined),
  );
  if (missingRequired) {
    return apiError("invalid_request", 400, {
      message: "Map every required field.",
    });
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    return apiError("invalid_request", 400, {
      message: "Could not read that file.",
    });
  }

  if (text.trim() === "") {
    return apiError("csv_empty", 422, { message: "That file is empty." });
  }

  let parsed;
  try {
    parsed = parseCsv(text);
  } catch (error) {
    return apiError("csv_malformed", 400, {
      message:
        error instanceof CsvParseError
          ? error.message
          : "That CSV could not be read.",
    });
  }

  if (parsed.rows.length === 0) {
    return apiError("csv_empty", 422, {
      message: "That file has no data rows.",
    });
  }

  if (parsed.rows.length > MAX_IMPORT_ROWS) {
    return apiError("csv_too_large", 413, {
      message: "Up to 1000 rows per import.",
    });
  }

  const outOfRange = Object.values(meta.data.mapping).some(
    (index) => index !== null && index >= parsed.headers.length,
  );
  if (outOfRange) {
    return apiError("invalid_request", 400, {
      message: "Check the column mapping.",
    });
  }

  try {
    const summary = await importCsvRows({
      kind: meta.data.kind,
      listId: meta.data.list_id,
      headers: parsed.headers,
      rows: parsed.rows,
      mapping: meta.data.mapping,
    });
    scheduleImportedCompanies(meta.data.kind, meta.data.mapping, parsed.rows);
    return json(summary);
  } catch (error) {
    if (error instanceof DataError) {
      if (error.code === "list_not_found") {
        return apiError("list_not_found", 404, {
          message: "That list no longer exists.",
        });
      }
      if (error.code === "invalid_list") {
        return apiError("invalid_list", 400, {
          message: "That list is for a different record type.",
        });
      }
    }

    logFailure(error);
    return apiError("import_failed", 500, {
      message: "The import failed. Try again.",
    });
  }
}
