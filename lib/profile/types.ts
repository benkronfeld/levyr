/**
 * Shapes of the People and Companies profile popups (spec §1.6, M16).
 * Client-safe: no server-only imports.
 */

/** One email between the owner and a contact. */
export interface ConversationEntry {
  id: string;
  direction: "outbound" | "inbound";
  /** `sequence` is a sequence step's email; `reply` is either side's answer. */
  kind: "sequence" | "reply";
  contact_id: string;
  contact_name: string;
  subject: string;
  /** Plain text, with quoted history trimmed. */
  text: string;
  /** A few words saying what the email is about. */
  summary: string;
  /** ISO timestamp. */
  at: string;
  sequence_name: string | null;
}

export interface CompanyContact {
  id: string;
  full_name: string;
  job_title: string | null;
  email: string | null;
}

interface ProfileBase {
  /** In the same order as `list_names`. */
  list_ids: string[];
  list_names: string[];
  /** http(s) pages the cached bio is grounded in. */
  bio_sources: string[];
  bio_generated_at: string | null;
  /** The Settings timezone, for displaying dates. */
  time_zone: string;
}

export interface PersonProfile extends ProfileBase {
  /** The first of `list_names`; the popup's name links to it. */
  first_list_id: string | null;
  /** Oldest first. */
  history: ConversationEntry[];
  /** True if some Gmail threads could not be read. */
  history_partial: boolean;
}

export interface CompanyProfile extends ProfileBase {
  /** People whose company text matches this company's name, sorted by name. */
  contacts: CompanyContact[];
}

/*
 * API (owner-gated, `no-store`):
 *   GET /api/leads/:id/profile        -> { profile: PersonProfile }
 *   GET /api/companies/:id/profile    -> { profile: CompanyProfile }
 */
