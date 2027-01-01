import { authorize } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/** Validates the request and hands it to the owner's consent page. */
export async function GET(request: Request): Promise<Response> {
  return authorize(request);
}
