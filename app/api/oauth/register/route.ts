import { register } from "@/lib/mcp/oauth";

/** Dynamic client registration. Public; Claude's addresses only. */
export async function POST(request: Request): Promise<Response> {
  return register(request);
}
