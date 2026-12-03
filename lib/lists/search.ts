export const MAX_SEARCH_TERM_LENGTH = 100;

const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;
const COLUMN_NAME = /^[a-z][a-z0-9_]*$/;

/** Columns the leads page searches. Kept fixed so callers never compose SQL. */
export const LEAD_SEARCH_COLUMNS = [
  "full_name",
  "email",
  "company",
  "job_title",
  "location",
] as const;

/** Columns the companies page searches. */
export const COMPANY_SEARCH_COLUMNS = ["name", "website", "location"] as const;

/**
 * Cleans a free-text search box value: strips control characters, collapses
 * whitespace, trims, caps at 100 characters, and returns null when nothing is
 * left to search for.
 */
export function sanitizeSearchTerm(input: string): string | null {
  const stripped = input
    .replace(CONTROL_CHARS, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (stripped === "") return null;

  return stripped.slice(0, MAX_SEARCH_TERM_LENGTH).trim();
}

/** Escapes Postgres LIKE metacharacters so the term matches literally. */
function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (match) => `\\${match}`);
}

/**
 * Double-quotes a PostgREST filter value. Inside quotes a backslash and a
 * double quote are escaped with a backslash, which is also what PostgREST
 * expects for commas, parentheses, colons, and periods.
 */
function quotePostgrestValue(value: string): string {
  return `"${value.replace(/[\\"]/g, (match) => `\\${match}`)}"`;
}

/**
 * A quoted, wildcarded ILIKE pattern: `%` + escaped term + `%`. The term is
 * escaped twice on purpose — once for LIKE (`%`, `_`, `\`) and once for the
 * PostgREST quoted string (`"`, `\`) — so a literal `%` in the search survives
 * both layers.
 */
export function toPostgrestIlikePattern(term: string): string {
  return quotePostgrestValue(`%${escapeLikePattern(term)}%`);
}

/**
 * Builds the `or=(...)` body for a search: `col.ilike."%term%",...`.
 * Column names are restricted to simple identifiers so a caller cannot inject
 * filter syntax; product code should pass LEAD_SEARCH_COLUMNS or
 * COMPANY_SEARCH_COLUMNS. Pass a term already through sanitizeSearchTerm.
 */
export function buildOrIlikeFilter(
  columns: readonly string[],
  term: string,
): string {
  const pattern = toPostgrestIlikePattern(term);

  return columns
    .map((column) => {
      if (!COLUMN_NAME.test(column)) {
        throw new Error(`Unsafe search column: ${column}`);
      }
      return `${column}.ilike.${pattern}`;
    })
    .join(",");
}
