import { apiOwnerGate } from "@/lib/api/owner";
import { decideConsent } from "@/lib/mcp/oauth";

/** Allow or Deny from the consent page. Owner session only. */
export async function POST(request: Request): Promise<Response> {
  const refused = await apiOwnerGate();
  if (refused !== null) return refused;
  return decideConsent(request);
}
