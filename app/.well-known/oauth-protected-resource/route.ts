import { protectedResourceMetadata } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/** RFC 9728: where the MCP endpoint's authorization server is. */
export async function GET(): Promise<Response> {
  return protectedResourceMetadata();
}
