import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { MCP_PROVIDERS, type DisconnectResponse } from "@/lib/mcp/types";
import { revokeProviderGrants } from "@/lib/supabase/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROVIDER_SCHEMA = z.enum(MCP_PROVIDERS);

/** DELETE /api/connections/:provider revokes all of that provider's grants. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ provider: string }> },
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const parsed = PROVIDER_SCHEMA.safeParse((await context.params).provider);
  if (!parsed.success) return apiError("connection_not_found", 404);

  try {
    const body: DisconnectResponse = {
      revoked: await revokeProviderGrants(parsed.data),
    };
    return json(body);
  } catch (error) {
    console.error(
      "DELETE /api/connections/:provider failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
