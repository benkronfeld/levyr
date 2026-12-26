import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { recoveryRequestSchema } from "@/lib/health/recovery-schema";
import { runRecovery } from "@/lib/recovery/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/health/recovery — one owner-requested recovery action. */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const parsed = recoveryRequestSchema.safeParse(await parseJson(request));
  if (!parsed.success) {
    return apiError("validation_error", 400, { field_errors: fieldErrors(parsed.error) });
  }

  try {
    return json(await runRecovery(parsed.data));
  } catch (error) {
    console.error(
      "POST /api/health/recovery failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
