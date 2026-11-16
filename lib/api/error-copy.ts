/**
 * Client-safe mapping from API error codes to short, human copy. Prefer a
 * server-provided `message`, then a field error, then a known code; never show
 * a raw snake_case code to the user.
 */

const COPY: Record<string, string> = {
  invalid_request: "Check the form and try again.",
  invalid_list: "That list is no longer available.",
  invalid_folder: "That folder is no longer available.",
  folder_not_found: "That folder no longer exists.",
  list_not_found: "That list no longer exists.",
  member_not_found: "That record no longer exists.",
  lead_not_found: "That lead no longer exists.",
  company_not_found: "That company no longer exists.",
  tag_not_found: "That tag no longer exists.",
  template_not_found: "That template no longer exists.",
  suppression_not_found: "That suppression entry no longer exists.",
  mailbox_not_found: "That mailbox no longer exists.",
  template_in_use:
    "This template is used by a sequence step and cannot be deleted.",
  duplicate_email: "A lead with this email already exists.",
  lead_in_enrollments: "This lead belongs to an enrollment and cannot be deleted.",
  unauthorized: "Your session expired. Sign in again.",
  internal_error: "Something went wrong. Try again.",
};

const FALLBACK = "Something went wrong. Try again.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Turns an API error payload into copy suitable for a form or dialog. */
export function friendlyApiErrorPayload(
  payload: unknown,
  fallback: string = FALLBACK,
): string {
  if (!isRecord(payload)) return fallback;

  if (typeof payload.message === "string" && payload.message.trim() !== "") {
    return payload.message;
  }

  if (isRecord(payload.field_errors)) {
    for (const value of Object.values(payload.field_errors)) {
      if (typeof value === "string" && value.trim() !== "") return value;
    }
  }

  if (typeof payload.error === "string") {
    return COPY[payload.error] ?? fallback;
  }

  return fallback;
}

/** Reads a fetch response body and returns friendly copy. */
export async function friendlyApiErrorResponse(
  response: Response,
  fallback: string = FALLBACK,
): Promise<string> {
  try {
    return friendlyApiErrorPayload(await response.json(), fallback);
  } catch {
    return fallback;
  }
}
