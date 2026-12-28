import { apiError, json } from "@/lib/api/responses";
import { readCredit, readUsage, visitorId } from "@/lib/demo/budget";
import { isDemo } from "@/lib/demo/mode";
import { visitorHash } from "@/lib/demo/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!isDemo()) return new Response(null, { status: 404 });

  try {
    const id = await visitorId(visitorHash(request.headers));
    const [credit, providers] = await Promise.all([
      readCredit(id),
      readUsage(id),
    ]);
    return credit === null
      ? apiError("demo_access_blocked", 403)
      : json({ ...credit, providers });
  } catch (error) {
    console.error(
      "GET /api/demo/credit failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("demo_unavailable", 503);
  }
}
