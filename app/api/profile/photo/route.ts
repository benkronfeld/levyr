import { photoSaveSchema } from "@/lib/account/photo";
import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { removePhoto, savePhoto } from "@/lib/supabase/profile-photo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function failed(method: string, error: unknown, message: string): Response {
  console.error(
    `${method} /api/profile/photo failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
  return apiError("internal_error", 500, { message });
}

/** POST — records a newly uploaded original and its crop. */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const parsed = photoSaveSchema.safeParse(await parseJson(request));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const profile = await savePhoto(parsed.data);
    return profile
      ? json({ profile })
      : apiError("upload_missing", 400, {
          message: "The upload did not finish. Try again.",
        });
  } catch (error) {
    return failed("POST", error, "Could not save the photo. Try again.");
  }
}

/** DELETE — removes the photo and its original. */
export async function DELETE(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    return json({ profile: await removePhoto() });
  } catch (error) {
    return failed("DELETE", error, "Could not remove the photo. Try again.");
  }
}
