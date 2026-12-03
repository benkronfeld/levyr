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
  sequence_not_found: "That sequence no longer exists.",
  enrollment_not_found: "That contact is no longer in this sequence.",
  thread_not_found: "That conversation is no longer available.",
  thread_open_failed: "The conversation could not be loaded. Try again.",
  recipient_suppressed:
    "That address is on the suppression list and cannot be emailed.",
  reply_unknown:
    "We couldn't confirm whether this reply was sent. Press Send again to re-check; use Start over only if you have confirmed it was not sent.",
  reply_send_failed: "The reply could not be sent. Your draft is still here.",
  invalid_reply_body: "Write a reply first.",
  sequence_not_draft:
    "This sequence has launched and can no longer be edited. Pause or resume it instead.",
  sequence_not_active: "This sequence is not active.",
  sequence_send_in_flight:
    "This sequence is sending an email right now. Try again in a minute.",
  sequence_no_mailbox: "Choose a sending mailbox before launching.",
  sequence_no_steps: "Add at least one email step before launching.",
  invalid_steps: "Check the email steps and try again.",
  invalid_audience: "Choose at least one lead to enroll.",
  no_eligible_leads: "None of the selected leads can be enrolled right now.",
  mailbox_not_active: "That mailbox is paused or disconnected.",
  duplicate_email: "A lead with this email already exists.",
  lookup_not_found: "That lookup no longer exists. Search again.",
  no_verified_email: "This lookup has no verified email to add.",
  finder_unavailable:
    "The email finder is unavailable right now. Try again in a minute.",
  finder_rate_limited:
    "The email finder is rate limited. Try again in a minute.",
  finder_insufficient_funds:
    "The email finder account is out of credit. Add funds in Generect, then try again.",
  finder_invalid_domain: "Enter a company domain like acme.com.",
  finder_claimed_email:
    "This person asked not to have their data processed, so no lookup is possible.",
  finder_failed: "The email lookup failed. Try again.",
  not_linkedin_url: "Paste a linkedin.com URL.",
  wrong_url_kind: "That is the wrong kind of LinkedIn URL.",
  import_unavailable:
    "The import is unavailable right now. Try again in a minute.",
  import_no_results: "No public details were found for that URL.",
  import_failed: "The import failed. Try again.",
  writing_unavailable:
    "Check writing is unavailable right now. Try again in a minute.",
  writing_failed: "The writing check failed. Try again.",
  writing_invalid_result:
    "The rewrite changed formatting or template attributes, so it wasn't applied. Try again.",
  lead_in_enrollments:
    "This lead has already been emailed in a sequence that is still running and cannot be deleted.",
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
