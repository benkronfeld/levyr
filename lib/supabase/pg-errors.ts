/**
 * Pure Postgres error classification. Client-safe on purpose: route handlers
 * and repositories both map database failures through this module.
 */

export type DataErrorCode =
  | "duplicate_email"
  | "lead_in_enrollments"
  | "invalid_list"
  | "invalid_folder"
  | "list_not_found"
  | "list_order_conflict"
  | "folder_not_found"
  | "lead_not_found"
  | "company_not_found"
  | "tag_not_found"
  | "duplicate_tag"
  | "member_not_found"
  | "template_not_found"
  | "template_in_use"
  | "mailbox_not_found"
  | "sequence_not_found"
  | "sequence_not_draft"
  | "sequence_not_active"
  | "sequence_send_in_flight"
  | "sequence_no_mailbox"
  | "sequence_no_steps"
  | "invalid_steps"
  | "invalid_audience"
  | "no_eligible_leads"
  | "mailbox_not_active"
  | "thread_not_found"
  | "thread_open_failed"
  | "reply_unknown"
  | "reply_send_failed"
  | "invalid_reply_recipient"
  | "reply_recipients_changed"
  | "lookup_not_found"
  | "no_verified_email"
  | "unknown";

/** A database failure already translated into a product-level error code. */
export class DataError extends Error {
  readonly code: DataErrorCode;

  constructor(code: DataErrorCode, message?: string) {
    super(message ?? code);
    this.name = "DataError";
    this.code = code;
  }
}

function pgErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

/** Postgres unique_violation. */
export function isUniqueViolation(error: unknown): boolean {
  return pgErrorCode(error) === "23505";
}

/** Postgres foreign_key_violation. */
export function isForeignKeyViolation(error: unknown): boolean {
  return pgErrorCode(error) === "23503";
}

/** The `guard_lead_delete` trigger's raise: plpgsql P0001, message-named. */
export function isLeadDeleteBlocked(error: unknown): boolean {
  if (pgErrorCode(error) !== "P0001") return false;
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" && message.includes("lead_in_enrollments");
}

const CONFLICT_CODES: ReadonlySet<DataErrorCode> = new Set<DataErrorCode>([
  "duplicate_email",
  "duplicate_tag",
  "lead_in_enrollments",
  "invalid_list",
  "invalid_folder",
  "list_order_conflict",
  "template_in_use",
  "sequence_not_draft",
  "sequence_not_active",
  "sequence_send_in_flight",
  "reply_unknown",
  "reply_recipients_changed",
  "no_verified_email",
]);

const NOT_FOUND_CODES: ReadonlySet<DataErrorCode> = new Set<DataErrorCode>([
  "list_not_found",
  "folder_not_found",
  "lead_not_found",
  "company_not_found",
  "tag_not_found",
  "member_not_found",
  "template_not_found",
  "mailbox_not_found",
  "sequence_not_found",
  "thread_not_found",
  "lookup_not_found",
]);

/** Product-level 400s: the request itself is invalid, not a conflict. */
export const BAD_REQUEST_CODES: ReadonlySet<DataErrorCode> = new Set<DataErrorCode>(
  [
    "sequence_no_mailbox",
    "sequence_no_steps",
    "invalid_steps",
    "invalid_audience",
    "no_eligible_leads",
    "mailbox_not_active",
    "invalid_reply_recipient",
  ],
);

/** A downstream service (Gmail) refused or failed the request. */
const BAD_GATEWAY_CODES: ReadonlySet<DataErrorCode> = new Set<DataErrorCode>([
  "reply_send_failed",
  "thread_open_failed",
]);

/** HTTP status for an error code: 409 conflict, 404 missing, 400 invalid, else 500. */
export function statusForDataError(code: DataErrorCode): number {
  if (CONFLICT_CODES.has(code)) return 409;
  if (NOT_FOUND_CODES.has(code)) return 404;
  if (BAD_REQUEST_CODES.has(code)) return 400;
  if (BAD_GATEWAY_CODES.has(code)) return 502;
  return 500;
}
