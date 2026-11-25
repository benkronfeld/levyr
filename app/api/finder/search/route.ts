import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { finderSearchSchema } from "@/lib/finder/schema";
import { searchFinder } from "@/lib/finder/service";
import { ProviderError } from "@/lib/providers/http";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** Maps a provider failure to the Finder page's error codes. */
function providerErrorResponse(error: ProviderError): Response {
  if (error.kind === "invalid_request") {
    if (error.detail === "claimed_email") {
      return apiError("finder_claimed_email", 409);
    }
    return apiError("finder_invalid_domain", 400);
  }

  if (error.kind === "rate_limited") {
    return apiError("finder_rate_limited", 429);
  }

  if (error.kind === "insufficient_funds") {
    return apiError("finder_insufficient_funds", 402);
  }

  if (error.kind === "auth") {
    return apiError("finder_unavailable", 503);
  }

  return apiError("finder_failed", 502);
}

/** POST /api/finder/search */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = finderSearchSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const { lookup, cached } = await searchFinder(parsed.data);
    return json({ lookup, cached });
  } catch (error) {
    if (error instanceof ProviderError) {
      if (error.kind !== "invalid_request") {
        logFailure("POST /api/finder/search", error);
      }
      return providerErrorResponse(error);
    }

    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }

    logFailure("POST /api/finder/search", error);
    return apiError("internal_error", 500);
  }
}
