import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { renderTemplate } from "@/lib/templates/render";
import { SAMPLE_LEAD } from "@/lib/templates/sample";
import { templatePreviewSchema } from "@/lib/templates/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/**
 * POST /api/templates/preview — renders a draft statelessly. No DB access: the
 * optional sample lead comes from the request and falls back to SAMPLE_LEAD.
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

  const parsed = templatePreviewSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const result = renderTemplate({
      subject: parsed.data.subject,
      body: parsed.data.body,
      lead: parsed.data.sample_lead ?? SAMPLE_LEAD,
    });

    return json({
      subject: result.subject,
      body: result.body,
      unresolved: result.unresolved,
    });
  } catch (error) {
    logFailure("POST /api/templates/preview", error);
    return apiError("internal_error", 500);
  }
}
