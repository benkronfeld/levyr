import { z } from "zod";

export const MAX_PAGE = 100_000;
export const MAX_PAGE_SIZE = 100;
/** Rows per page for every table but Signals. There is no picker. */
export const DEFAULT_PAGE_SIZE = 25;

/** Rows per page for the Signals table. */
export const SEQUENCE_PAGE_SIZE = 10;

/**
 * Shared page/page_size fields. Coerces query-string values so routes can pass
 * `searchParams` objects straight in. Defaults: page 1, page_size 25.
 */
export const paginationSchema = z.object({
  page: z.coerce
    .number()
    .int("Page must be a whole number.")
    .min(1, "Page must be at least 1.")
    .max(MAX_PAGE, "Page is too large.")
    .default(1),
  page_size: z.coerce
    .number()
    .int("Page size must be a whole number.")
    .min(1, "Page size must be at least 1.")
    .max(MAX_PAGE_SIZE, `Page size must be at most ${MAX_PAGE_SIZE}.`)
    .default(DEFAULT_PAGE_SIZE),
});

export type PaginationInput = z.infer<typeof paginationSchema>;

export interface PageRange {
  from: number;
  to: number;
}

/** Inclusive Supabase range for a 1-based page. */
export function pageRange(page: number, pageSize: number): PageRange {
  return { from: (page - 1) * pageSize, to: page * pageSize - 1 };
}

/** Number of pages for a row count; zero rows means zero pages. */
export function totalPages(total: number, pageSize: number): number {
  if (total <= 0) return 0;
  return Math.ceil(total / pageSize);
}
