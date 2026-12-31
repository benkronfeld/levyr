import { photoUploadSchema } from "@/lib/account/photo";
import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { createPhotoUpload } from "@/lib/supabase/profile-photo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST — a signed upload URL, so the bytes never pass through Vercel. */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const parsed = photoUploadSchema.safeParse(await parseJson(request));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    return json(await createPhotoUpload(parsed.data.content_type));
  } catch (error) {
    console.error(
      "POST /api/profile/photo/upload failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("storage_error", 500, {
      message: "Could not prepare the upload. Try again.",
    });
  }
}
