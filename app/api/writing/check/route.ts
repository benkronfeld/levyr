import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { writingCheckRequestSchema } from "@/lib/writing/schema";
import { checkWriting } from "@/lib/writing/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/**
 * POST /api/writing/check — one copy-edit call. Stateless: nothing is stored
 * and nothing is applied here; the client shows the rewrite for review.
 */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = writingCheckRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const outcome = await checkWriting(parsed.data);

    if (outcome.status === "ok") {
      return json({ subject: outcome.subject, body: outcome.body });
    }

    if (outcome.status === "rejected") {
      return apiError("writing_invalid_result", 422, {
        message:
          "The rewrite changed formatting or template attributes, so it wasn't applied. Try again.",
        issues: outcome.issues,
      });
    }

    if (outcome.reason === "not_configured") {
      return apiError("writing_unavailable", 503, {
        message: "Check writing is unavailable right now. Try again in a minute.",
      });
    }

    return apiError("writing_failed", 502, {
      message: "The writing check failed. Try again.",
    });
  } catch (error) {
    logFailure("POST /api/writing/check", error);
    return apiError("internal_error", 500);
  }
}
