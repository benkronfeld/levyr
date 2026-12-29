import { profileUpdateSchema } from "@/lib/account/schema";
import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { saveProfile } from "@/lib/supabase/account";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PATCH /api/profile — any of the name, photo and social links. */
export async function PATCH(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const parsed = profileUpdateSchema.safeParse(await parseJson(request));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    return json({ profile: await saveProfile(parsed.data) });
  } catch (error) {
    console.error(
      "PATCH /api/profile failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
