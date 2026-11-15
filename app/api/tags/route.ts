import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { tagCreateSchema } from "@/lib/companies/schema";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import { createOrGetTag, listTags } from "@/lib/supabase/tags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function logFailure(scope: string, error: unknown): void {
  console.error(
    `${scope}:`,
    error instanceof Error ? error.name : "unknown error",
  );
}

export async function GET(): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  try {
    const tags = await listTags();
    return json({ tags });
  } catch (error) {
    logFailure("GET /api/tags failed", error);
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

  const parsed = tagCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const result = await createOrGetTag(parsed.data.name);
    return json(result, result.created ? 201 : 200);
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("POST /api/tags failed", error);
    return apiError("internal_error", 500);
  }
}
