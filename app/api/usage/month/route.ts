import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { getMonthUsageBar } from "@/lib/usage/month-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/usage/month */
export async function GET(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    return json(await getMonthUsageBar());
  } catch (error) {
    console.error(
      "GET /api/usage/month failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
