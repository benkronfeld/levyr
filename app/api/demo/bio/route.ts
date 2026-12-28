import { z } from "zod";

import { apiError, fieldErrors, json } from "@/lib/api/responses";
import { findDemoBio } from "@/lib/demo/bio-service";
import { visitorId } from "@/lib/demo/budget";
import {
  DEMO_FIND_STATUS,
  DemoFindError,
} from "@/lib/demo/find-service";
import { isDemo } from "@/lib/demo/mode";
import { visitorHash } from "@/lib/demo/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const optional = (max: number) => z.string().trim().min(1).max(max).nullable();
const bodySchema = z.strictObject({
  kind: z.enum(["person", "company"]),
  name: z.string().trim().min(1).max(200),
  company: optional(200),
  domain: optional(200),
  find_email: z.boolean(),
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
    const { find_email, ...fields } = parsed.data;
    return json(
      await findDemoBio({
        ...fields,
        inviteId: await visitorId(visitorHash(request.headers)),
        findEmail: find_email,
      }),
    );
  } catch (error) {
    if (error instanceof DemoFindError) {
      return apiError(error.code, DEMO_FIND_STATUS[error.code]);
    }
    // Names only: an error message could echo what was searched.
    console.error(
      "POST /api/demo/bio failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("demo_search_unavailable", 503);
  }
}
