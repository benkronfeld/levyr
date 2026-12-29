/**
 * Company row shapes shared by the UI, route handlers, and repositories.
 * Client-safe: no server-only imports.
 */

import type { LeadPriority } from "@/lib/leads/types";
import type { PopupData } from "@/lib/profile/popup";
import type { Tag } from "@/lib/tags/types";

export type { Tag };

export interface CompanyRow {
  id: string;
  name: string;
  website: string | null;
  location: string | null;
  industry: string | null;
  size: string | null;
  linkedin_url: string | null;
  /** Set by hand only; null means unranked. */
  priority: LeadPriority | null;
  created_at: string;
  /** Icon/logo URL discovered from the website; null means initials. */
  logo_url: string | null;
  /** Cached three-sentence bio; null until generated on the profile card. */
  bio: string | null;
  tags: Tag[];
  list_ids: string[];
}

/** A stored logo. A null `src` means none was found: show the initials. */
export interface CompanyLogo {
  src: string | null;
  background: "black" | "white" | null;
}

/** By `logoKey`. A missing name has never been looked up. */
export type CompanyLogos = Record<string, CompanyLogo>;

export interface CompanyPage {
  companies: CompanyRow[];
  logos?: CompanyLogos;
  /** What the profile popups show, loaded with the page. */
  popups?: PopupData;
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}
