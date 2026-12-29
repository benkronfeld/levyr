import { documentRecordSchema } from "@/lib/account/schema";
import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { recordDocument } from "@/lib/supabase/account";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST — lists a file that has just been uploaded. */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const parsed = documentRecordSchema.safeParse(await parseJson(request));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const document = await recordDocument(parsed.data);
    return document
      ? json({ document }, 201)
      : apiError("upload_not_found", 404, {
          message: "Upload failed. Try again.",
        });
  } catch (error) {
    console.error(
      "POST /api/profile/documents failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
