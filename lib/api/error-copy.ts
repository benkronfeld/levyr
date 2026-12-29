/**
 * Client-safe mapping from API error codes to short, human copy. Prefer a
 * server-provided `message`, then a field error, then a known code; never show
 * a raw snake_case code to the user.
 */

import { FIND_TIMED_OUT } from "@/lib/progress/stages";

const COPY: Record<string, string> = {
  invalid_request: "Check the form and try again.",
  invalid_list: "That list is no longer available.",
  invalid_folder: "That folder is no longer available.",
  folder_not_found: "That folder no longer exists.",
  list_not_found: "That list no longer exists.",
  list_order_conflict: "Your lists changed while saving. Try again.",
  member_not_found: "That record no longer exists.",
  lead_not_found: "That lead no longer exists.",
  company_not_found: "That company no longer exists.",
  duplicate_company: "That company is already in this list.",
  tag_not_found: "That tag no longer exists.",
  template_not_found: "That template no longer exists.",
  mailbox_not_found: "That mailbox no longer exists.",
  template_in_use:
    "This template is used by a signal step and cannot be deleted.",
  sequence_not_found: "That signal no longer exists.",
  enrollment_not_found: "That contact is no longer in this signal.",
  thread_not_found: "That conversation is no longer available.",
  thread_open_failed: "The conversation could not be loaded. Try again.",
  reply_unknown:
    "We couldn't confirm whether this reply was sent. Press Send again to re-check; use Start over only if you have confirmed it was not sent.",
  reply_send_failed: "The reply could not be sent. Your draft is still here.",
  invalid_reply_body: "Write a reply first.",
  invalid_reply_recipient:
    "That person is not on this conversation. Nothing was sent.",
  reply_recipients_changed:
    "The recipients changed, so nothing was sent. Check who will receive it, then press Send again.",
  sequence_not_draft:
    "This signal has launched and can no longer be edited. Pause or resume it instead.",
  sequence_not_active: "This signal is not active.",
  sequence_send_in_flight:
    "This signal is sending an email right now. Try again in a minute.",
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
    "The email finder account is out of credit. Add funds at won.dev, then try again.",
  finder_invalid_domain: "Enter a company domain like acme.com.",
  finder_claimed_email:
    "This person asked not to have their data processed, so no lookup is possible.",
  finder_failed: "The email lookup failed. Try again.",
  not_linkedin_url: "Paste a linkedin.com URL.",
  wrong_url_kind: "That is the wrong kind of LinkedIn URL.",
  find_timed_out: FIND_TIMED_OUT,
  import_unavailable:
    "The import is unavailable right now. Try again in a minute.",
  import_no_results: "No public details were found for that URL.",
  import_failed: "The import failed. Try again.",
  lead_in_enrollments:
    "This lead has already been emailed in a signal that is still running and cannot be deleted.",
  chat_unavailable: "DeepSeek is having trouble. Try again in a minute.",
  chat_unreachable:
    "Could not connect to DeepSeek. Check your network, then try again.",
  chat_not_configured:
    "The assistant is not set up. Add the DeepSeek key and model.",
  chat_key_rejected: "DeepSeek rejected the API key. Check the key.",
  chat_rate_limited: "The assistant is rate limited. Try again in a minute.",
  chat_timeout: "The assistant took too long. Try a narrower question.",
  chat_failed: "The assistant could not answer that. Try rephrasing it.",
  demo_unavailable: "That isn't available in the demo right now.",
  demo_credit_exhausted: "The demo's credit is used up.",
  demo_access_blocked: "AI chat isn't available to you in this demo.",
  demo_search_unavailable: "Search isn't available in the demo right now.",
  demo_search_exhausted: "The demo's search credits are used up.",
  demo_nothing_found: "No public details were found. Check the name and link.",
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
