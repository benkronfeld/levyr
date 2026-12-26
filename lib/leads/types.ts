/**
 * Lead row shapes shared by the UI, route handlers, and repositories.
 * Client-safe: no server-only imports.
 */

/**
 * Derived from the latest enrollment; never stored on `leads` itself.
 * `not_enrolled` means the lead has no enrollment at all.
 */
import type { CompanyLogos, CompanyRow } from "@/lib/companies/types";
import type { PopupData } from "@/lib/profile/popup";

export type SendingStatus =
  | "not_enrolled"
  | "active"
  | "replied"
  | "bounced"
  | "completed"
  | "stopped";

/** Manual outreach priority; null means the lead has not been ranked. */
export const LEAD_PRIORITIES = ["low", "medium", "high"] as const;
export type LeadPriority = (typeof LEAD_PRIORITIES)[number];

export interface LeadRow {
  id: string;
  full_name: string;
  /** Null when no verified address is known; the contact may still be recorded. */
  email: string | null;
  linkedin_url: string | null;
  company: string | null;
  job_title: string | null;
  /** The person's current city and state, for example "Boston, MA". */
  location: string | null;
  /** Typed by hand; never filled by enrichment or autofill. */
  phone: string | null;
  priority: LeadPriority | null;
  created_at: string;
  /** Cached three-sentence bio; null until generated on the profile card. */
  bio: string | null;
  list_ids: string[];
  sending_status: SendingStatus;
}

export interface LeadPage {
  leads: LeadRow[];
  /** Saved companies these people name, for their company cards. */
  companies?: CompanyRow[];
  logos?: CompanyLogos;
  /** What the profile popups show, loaded with the page. */
  popups?: PopupData;
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}
