import { z } from "zod";

import { apiError, fieldErrors, json } from "@/lib/api/responses";
import { visitorId } from "@/lib/demo/budget";
import { findDemoEmail } from "@/lib/demo/email-service";
import {
  DEMO_FIND_STATUS,
  DemoFindError,
} from "@/lib/demo/find-service";
import { isDemo } from "@/lib/demo/mode";
import { visitorHash } from "@/lib/demo/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bodySchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  domain: z.string().trim().min(1).max(200),
});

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
    return json(
      await findDemoEmail({
        ...parsed.data,
        inviteId: await visitorId(visitorHash(request.headers)),
      }),
    );
  } catch (error) {
    if (error instanceof DemoFindError) {
      return apiError(error.code, DEMO_FIND_STATUS[error.code]);
    }
    // Names only: an error message could echo what was searched.
    console.error(
      "POST /api/demo/email failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("demo_search_unavailable", 503);
  }
}
