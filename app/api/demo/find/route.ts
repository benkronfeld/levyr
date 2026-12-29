import { z } from "zod";

import { apiError, fieldErrors, json } from "@/lib/api/responses";
import { visitorId } from "@/lib/demo/budget";
import {
  DEMO_FIND_STATUS,
  DemoFindError,
  findDemoLead,
} from "@/lib/demo/find-service";
import { isDemo } from "@/lib/demo/mode";
import { visitorHash } from "@/lib/demo/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const text = (max: number) => z.string().trim().min(1).max(max);
const bodySchema = z.strictObject({
  full_name: text(200),
  identifier: text(500),
  /** A LinkedIn profile given with a domain. */
  profile_url: text(500).optional(),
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
    const inviteId = await visitorId(visitorHash(request.headers));
    return json(
      await findDemoLead({
        inviteId,
        fullName: parsed.data.full_name,
        identifier: parsed.data.identifier,
        profileUrl: parsed.data.profile_url,
      }),
    );
  } catch (error) {
    if (error instanceof DemoFindError) {
      return apiError(error.code, DEMO_FIND_STATUS[error.code]);
    }
    // Names only: an error message could echo what was searched.
    console.error(
      "POST /api/demo/find failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("demo_search_unavailable", 503);
  }
}
