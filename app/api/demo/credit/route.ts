import { apiError, json } from "@/lib/api/responses";
import {
  readCredit,
  readSearchesUsed,
  readUsage,
  visitorId,
} from "@/lib/demo/budget";
import { visitorSearchCap } from "@/lib/demo/find-service";
import { isDemo } from "@/lib/demo/mode";
import { visitorHash } from "@/lib/demo/visitor";
import { buildDemoBar, type UsageBarData } from "@/lib/usage/month";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The usage bar; null when unreadable, so the credit figures still show. */
async function searchBar(id: string): Promise<UsageBarData | null> {
  try {
    return buildDemoBar({
      today: new Date().toISOString().slice(0, 10),
      used: await readSearchesUsed(id),
      cap: visitorSearchCap(),
    });
  } catch (error) {
    console.error(
      "GET /api/demo/credit searches failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return null;
  }
}

export async function GET(request: Request): Promise<Response> {
  if (!isDemo()) return new Response(null, { status: 404 });

  try {
    const id = await visitorId(visitorHash(request.headers));
    const [credit, providers, searches] = await Promise.all([
      readCredit(id),
      readUsage(id),
      searchBar(id),
    ]);
    return credit === null
      ? apiError("demo_access_blocked", 403)
      : json({ ...credit, providers, searches });
  } catch (error) {
    console.error(
      "GET /api/demo/credit failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("demo_unavailable", 503);
  }
}
