import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { addCompanyFromIdentifier, DuplicateCompanyError } from "@/lib/companies/find";
import { companyFindSchema } from "@/lib/companies/find-schema";
import { withRequestDeadline } from "@/lib/finder/deadline";
import { FindCancelledError, withFindLimit } from "@/lib/progress/limit";
import { withProgress } from "@/lib/progress/report";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Find company: a name plus a domain or LinkedIn page fills the whole row. */
export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  return withProgress(request, (cancelled) => findCompany(request, cancelled));
}

async function findCompany(
  request: Request,
  cancelled: AbortSignal,
): Promise<Response> {
  const body = await parseJson(request);
  if (body === null) return apiError("invalid_request", 400);

  const parsed = companyFindSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const added = await withFindLimit(cancelled, () =>
      withRequestDeadline(() => addCompanyFromIdentifier(parsed.data)),
    );
    return json(added, 201);
  } catch (error) {
    if (error instanceof FindCancelledError) {
      return apiError("find_timed_out", 504);
    }
    if (error instanceof DuplicateCompanyError) {
      return apiError("duplicate_company", 409);
    }
    if (error instanceof DataError) {
      const status =
        error.code === "invalid_list" ? 400 : statusForDataError(error.code);
      return apiError(error.code, status);
    }
    console.error(
      "POST /api/companies/find failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
