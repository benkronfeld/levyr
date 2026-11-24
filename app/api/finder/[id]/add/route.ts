import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { finderAddSchema, finderLookupIdSchema } from "@/lib/finder/schema";
import { addFinderLookupToLead } from "@/lib/finder/service";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** POST /api/finder/:id/add */
export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!finderLookupIdSchema.safeParse(id).success) {
    return apiError("lookup_not_found", 404);
  }

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = finderAddSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const lead = await addFinderLookupToLead(id, parsed.data.list_ids);
    return json({ lead }, 201);
  } catch (error) {
    if (error instanceof DataError) {
      if (error.code === "lookup_not_found") {
        return apiError("lookup_not_found", 404);
      }
      if (error.code === "no_verified_email" || error.code === "duplicate_email") {
        return apiError(error.code, 409);
      }
      if (error.code === "invalid_list") {
        return apiError("invalid_list", 400);
      }
      return apiError(error.code, statusForDataError(error.code));
    }

    logFailure("POST /api/finder/:id/add", error);
    return apiError("internal_error", 500);
  }
}
