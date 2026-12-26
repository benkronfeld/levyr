import { z } from "zod";

export const MAX_PAGE = 100_000;
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 50;

/** The sizes offered by the table footer's per-page picker. */
export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

export type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];

/** The remembered per-page preference (one year, path `/`). */
export const PAGE_SIZE_COOKIE = "gatherer_page_size";

/**
 * All sequences has its own sizes and its own cookie, so its choice and the
 * other tables' choice do not overwrite each other.
 */
export const SEQUENCE_PAGE_SIZE_OPTIONS = [5, 10, 20] as const;
export const DEFAULT_SEQUENCE_PAGE_SIZE = 5;
export const SEQUENCE_PAGE_SIZE_COOKIE = "gatherer_signal_page_size";

export type SequencePageSizeOption =
  (typeof SEQUENCE_PAGE_SIZE_OPTIONS)[number];

/** Reads a cookie value into an All sequences size, or null when it is not one. */
export function parseSequencePageSizeOption(
  value: unknown,
): SequencePageSizeOption | null {
  return (
    SEQUENCE_PAGE_SIZE_OPTIONS.find((size) => String(size) === String(value)) ??
    null
  );
}

/** True for one of the picker's sizes. */
export function isPageSizeOption(value: unknown): value is PageSizeOption {
  return (
    typeof value === "number" &&
    (PAGE_SIZE_OPTIONS as readonly number[]).includes(value)
  );
}

/** Reads a cookie or query value into a picker size, or null when it is not one. */
export function parsePageSizeOption(value: unknown): PageSizeOption | null {
  if (value === null || value === undefined || value === "") return null;
  const numeric = typeof value === "string" ? Number(value) : value;
  return isPageSizeOption(numeric) ? numeric : null;
}

/**
 * The picker size for a request: an explicit `?page_size=` wins, otherwise the
 * remembered preference. A value outside 25/50/100 (an old or hand-edited URL)
 * falls back to the preference, so the footer always has a valid selection.
 */
export function resolvePageSize(
  value: unknown,
  preferred: PageSizeOption,
): PageSizeOption {
  return parsePageSizeOption(value) ?? preferred;
}

/**
 * Shared page/page_size fields. Coerces query-string values so routes can pass
 * `searchParams` objects straight in. Defaults: page 1, page_size 50.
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
