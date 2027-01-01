/** Shared shapes for LinkedIn import. Client-safe. */

export type ImportNotice =
  | "email_not_found"
  | "email_lookup_failed"
  | "email_lookup_skipped";

export interface LeadImportResult {
  full_name: string | null;
  linkedin_url: string;
  company: string | null;
  job_title: string | null;
  /** As the profile or a grounded web result states it; formatted before saving. */
  location: string | null;
  email: string | null;
  email_status: "valid" | "accept_all" | null;
  sources: string[];
  notices: ImportNotice[];
}
