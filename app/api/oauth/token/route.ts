import { token } from "@/lib/mcp/oauth";

/** Code exchange and refresh. PKCE or the refresh token is the credential. */
export async function POST(request: Request): Promise<Response> {
  return token(request);
}
