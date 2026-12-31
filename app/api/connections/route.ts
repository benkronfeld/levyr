import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { mcpConfig } from "@/lib/mcp/config";
import { buildConnections } from "@/lib/mcp/connections";
import type { ConnectionsResponse } from "@/lib/mcp/types";
import { listGrants } from "@/lib/supabase/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/connections */
export async function GET(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    const config = mcpConfig();
    // Until MCP is set up nothing can be connected, so nothing is read.
    const grants = config === null ? [] : await listGrants();
    const body: ConnectionsResponse = {
      configured: config !== null,
      address: config?.resource ?? null,
      connections: buildConnections(grants, new Date()),
    };
    return json(body);
  } catch (error) {
    console.error(
      "GET /api/connections failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
