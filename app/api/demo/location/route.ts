import { apiError, json } from "@/lib/api/responses";
import { visitorId } from "@/lib/demo/budget";
import { demoLocationSchema } from "@/lib/demo/location-schema";
import { completeDemoLocation } from "@/lib/demo/location-service";
import { isDemo } from "@/lib/demo/mode";
import { visitorHash } from "@/lib/demo/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: Request): Promise<Response> {
  if (!isDemo()) return new Response(null, { status: 404 });

  // Another site cannot send this type without a preflight, which fails.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return apiError("invalid_request", 400);
  }

  const parsed = demoLocationSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) return apiError("invalid_request", 400);

  try {
    return json(
      await completeDemoLocation(
        await visitorId(visitorHash(request.headers)),
        parsed.data.location,
        parsed.data.context,
      ),
    );
  } catch (error) {
    // Names only: an error message could echo what was typed.
    console.error(
      "POST /api/demo/location failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("demo_unavailable", 503);
  }
}
