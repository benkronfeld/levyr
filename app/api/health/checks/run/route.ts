import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { loadTwoDayReport, runTwoDayChecks } from "@/lib/health/two-day/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/health/checks/run — the owner's **Run now**. */
export async function POST(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    await runTwoDayChecks("manual");
    return json(await loadTwoDayReport());
  } catch (error) {
    console.error(
      "POST /api/health/checks/run failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
