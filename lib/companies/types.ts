/**
 * Company row shapes shared by the UI, route handlers, and repositories.
 * Client-safe: no server-only imports.
 */

import type { Tag } from "@/lib/tags/types";

export type { Tag };

export interface CompanyRow {
  id: string;
  name: string;
  website: string | null;
  location: string | null;
  size: string | null;
  created_at: string;
  tags: Tag[];
  list_ids: string[];
}

export interface CompanyPage {
  companies: CompanyRow[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}
