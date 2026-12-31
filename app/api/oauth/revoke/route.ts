import { revoke } from "@/lib/mcp/oauth";

export async function POST(request: Request): Promise<Response> {
  return revoke(request);
}
