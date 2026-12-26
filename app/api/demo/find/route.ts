import { z } from "zod";

import { apiError, fieldErrors, json } from "@/lib/api/responses";
import { visitorId } from "@/lib/demo/budget";
import { DemoFindError, findDemoLead } from "@/lib/demo/find-service";
import { isDemo } from "@/lib/demo/mode";
import { visitorHash } from "@/lib/demo/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const text = (max: number) => z.string().trim().min(1).max(max);
const bodySchema = z.strictObject({
  full_name: text(200),
  identifier: text(500),
});

const STATUS: Record<DemoFindError["code"], number> = {
  demo_search_unavailable: 503,
  demo_search_exhausted: 402,
  demo_credit_exhausted: 402,
  demo_access_blocked: 403,
  demo_nothing_found: 422,
};

export async function POST(request: Request): Promise<Response> {
  if (!isDemo()) return new Response(null, { status: 404 });

  // Another site cannot send this type without a preflight, which fails.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return apiError("invalid_request", 400);
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const inviteId = await visitorId(visitorHash(request.headers));
    return json(
      await findDemoLead({
        inviteId,
        fullName: parsed.data.full_name,
        identifier: parsed.data.identifier,
      }),
    );
  } catch (error) {
    if (error instanceof DemoFindError) {
      return apiError(error.code, STATUS[error.code]);
    }
    // Names only: an error message could echo what was searched.
    console.error(
      "POST /api/demo/find failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("demo_search_unavailable", 503);
  }
}
