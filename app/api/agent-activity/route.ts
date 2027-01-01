import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import type { AgentActivityResponse } from "@/lib/mcp/types";
import { listActivity } from "@/lib/supabase/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMIT = 30;

/** GET /api/agent-activity, newest first. */
export async function GET(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    const body: AgentActivityResponse = {
      activity: await listActivity(LIMIT),
    };
    return json(body);
  } catch (error) {
    console.error(
      "GET /api/agent-activity failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
