/**
 * Lead row shapes shared by the UI, route handlers, and repositories.
 * Client-safe: no server-only imports.
 */

/**
 * Derived from the latest enrollment; never stored on `leads` itself.
 * `not_enrolled` means the lead has no enrollment at all.
 */
export type SendingStatus =
  | "not_enrolled"
  | "active"
  | "replied"
  | "bounced"
  | "completed"
  | "stopped";

export interface LeadRow {
  id: string;
  full_name: string;
  email: string;
  linkedin_url: string | null;
  company: string | null;
  job_title: string | null;
  created_at: string;
  list_ids: string[];
  sending_status: SendingStatus;
}

export interface LeadPage {
  leads: LeadRow[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}
