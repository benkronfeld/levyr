import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { loadHealthReport } from "@/lib/health/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/health */
export async function GET(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    return json(await loadHealthReport());
  } catch (error) {
    console.error(
      "GET /api/health failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
