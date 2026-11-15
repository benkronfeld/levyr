import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { createTemplate, listTemplates } from "@/lib/supabase/templates";
import { templateCreateSchema } from "@/lib/templates/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** GET /api/templates */
export async function GET(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    const templates = await listTemplates();
    return json({ templates });
  } catch (error) {
    logFailure("GET /api/templates", error);
    return apiError("internal_error", 500);
  }
}

/** POST /api/templates */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = templateCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const template = await createTemplate(parsed.data);
    return json({ template }, 201);
  } catch (error) {
    logFailure("POST /api/templates", error);
    return apiError("internal_error", 500);
  }
}
