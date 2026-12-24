import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { addCompanyFromWebsite } from "@/lib/companies/add-service";
import {
  companyAutoCreateSchema,
  companyListQuerySchema,
} from "@/lib/companies/schema";
import { listCompanies } from "@/lib/supabase/companies";
import { getList } from "@/lib/supabase/lists";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function logFailure(scope: string, error: unknown): void {
  console.error(
    `${scope}:`,
    error instanceof Error ? error.name : "unknown error",
  );
}

/**
 * A list that cannot hold companies is a bad request (400); every other
 * DataError keeps the shared status mapping.
 */
function dataErrorResponse(error: DataError): Response {
  const status =
    error.code === "invalid_list" ? 400 : statusForDataError(error.code);
  return apiError(error.code, status);
}

export async function GET(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const url = new URL(request.url);
  const parsed = companyListQuerySchema.safeParse({
    list_id: url.searchParams.get("list_id") ?? undefined,
    q: url.searchParams.get("q") ?? undefined,
    page: url.searchParams.get("page") ?? undefined,
    page_size: url.searchParams.get("page_size") ?? undefined,
  });

  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const list = await getList(parsed.data.list_id);
    if (list === null) return apiError("list_not_found", 404);
    if (list.type !== "companies") return apiError("invalid_list", 400);

    const page = await listCompanies({
      listId: parsed.data.list_id,
      q: parsed.data.q,
      page: parsed.data.page,
      pageSize: parsed.data.page_size,
    });
    return json(page);
  } catch (error) {
    if (error instanceof DataError) return dataErrorResponse(error);
    logFailure("GET /api/companies failed", error);
    return apiError("internal_error", 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Enter a valid JSON object." },
    });
  }

  const parsed = companyAutoCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const company = await addCompanyFromWebsite(parsed.data);
    return json({ company }, 201);
  } catch (error) {
    if (error instanceof DataError) return dataErrorResponse(error);
    logFailure("POST /api/companies failed", error);
    return apiError("internal_error", 500);
  }
}
