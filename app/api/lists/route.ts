import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { listCreateSchema, listQuerySchema } from "@/lib/lists/schema";
import { createList, listLists } from "@/lib/supabase/lists";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function internalError(route: string, error: unknown): Response {
  console.error(
    `${route} failed:`,
    error instanceof Error ? error.name : "unknown error",
  );
  return apiError("internal_error", 500);
}

/**
 * An invalid folder reference is a client input error (400), not a state
 * conflict; all other product codes use the shared mapping.
 */
function dataErrorResponse(error: DataError): Response {
  const status =
    error.code === "invalid_folder" ? 400 : statusForDataError(error.code);
  return apiError(error.code, status);
}

/** GET /api/lists?type=leads|companies */
export async function GET(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  const parsed = listQuerySchema.safeParse({ type: params.get("type") });
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const lists = await listLists(parsed.data.type);
    return json({ lists });
  } catch (error) {
    return internalError("GET /api/lists", error);
  }
}

/** POST /api/lists */
export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const body = await parseJson(request);
  const parsed = listCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const list = await createList(parsed.data);
    return json({ list }, 201);
  } catch (error) {
    if (error instanceof DataError) return dataErrorResponse(error);
    return internalError("POST /api/lists", error);
  }
}
