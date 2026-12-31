import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { loadTwoDayReport } from "@/lib/health/two-day/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/health/checks — the last run of the two-day checks. */
export async function GET(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    return json(await loadTwoDayReport());
  } catch (error) {
    console.error(
      "GET /api/health/checks failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
