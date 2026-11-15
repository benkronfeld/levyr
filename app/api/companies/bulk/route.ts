import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { bulkActionSchema } from "@/lib/lists/schema";
import {
  addCompaniesToLists,
  deleteCompanies,
  removeCompaniesFromLists,
} from "@/lib/supabase/companies";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/companies/bulk — one action over a selection of companies. */
export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const body = await parseJson(request);
  const parsed = bulkActionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    if (parsed.data.action === "delete") {
      return json(await deleteCompanies(parsed.data.ids));
    }

    if (parsed.data.action === "add_lists") {
      await addCompaniesToLists(parsed.data.ids, parsed.data.list_ids);
    } else {
      await removeCompaniesFromLists(parsed.data.ids, parsed.data.list_ids);
    }

    return json({ ok: true });
  } catch (error) {
    if (error instanceof DataError) {
      if (error.code === "invalid_list") return apiError("invalid_list", 400);
      return apiError(error.code, statusForDataError(error.code));
    }
    console.error(
      "POST /api/companies/bulk failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("internal_error", 500);
  }
}
