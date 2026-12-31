import { authorizationServerMetadata } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/** RFC 8414. */
export async function GET(): Promise<Response> {
  return authorizationServerMetadata();
}
