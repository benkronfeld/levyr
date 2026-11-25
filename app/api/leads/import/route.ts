import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { AiProviderError } from "@/lib/ai/deepseek";
import { linkedinUrlBodySchema } from "@/lib/import/schema";
import {
  ImportEmptyError,
  ImportUrlError,
  importLeadFromLinkedIn,
} from "@/lib/import/service";
import { ProviderError } from "@/lib/providers/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NOT_LINKEDIN_MESSAGE = "Paste a linkedin.com URL.";
const WRONG_KIND_MESSAGE =
  "That looks like a company page. Use a LinkedIn profile URL.";

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** Imports a lead's public details from a LinkedIn profile URL. Writes nothing. */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = linkedinUrlBodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const result = await importLeadFromLinkedIn(parsed.data.linkedin_url);
    return json(result);
  } catch (error) {
    if (error instanceof ImportUrlError) {
      if (error.code === "wrong_url_kind") {
        return apiError("wrong_url_kind", 400, {
          message: WRONG_KIND_MESSAGE,
        });
      }
      return apiError("not_linkedin_url", 400, {
        message: NOT_LINKEDIN_MESSAGE,
      });
    }

    if (error instanceof ImportEmptyError) {
      return apiError("import_no_results", 422);
    }

    if (error instanceof ProviderError) {
      if (error.kind === "no_result") {
        return apiError("import_no_results", 422);
      }
      return apiError("import_unavailable", 502);
    }

    if (error instanceof AiProviderError) {
      return apiError("import_unavailable", 502);
    }

    logFailure("POST /api/leads/import", error);
    return apiError("internal_error", 500);
  }
}
