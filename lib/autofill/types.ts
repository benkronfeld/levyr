/**
 * Shapes shared by the autofill route, the server pipeline, and the client
 * hook. Client-safe: no server-only imports.
 */

export type AutofillKind = "leads" | "companies";

/** Lead fields the table action may fill, in display order. */
export type LeadAutofillField =
  | "job_title"
  | "company"
  | "location"
  | "email"
  | "linkedin_url"
  | "priority";

/** Company fields the table action may fill, in display order. */
export type CompanyAutofillField =
  | "website"
  | "location"
  | "industry"
  | "size"
  | "linkedin_url"
  | "tags";

/**
 * One row's outcome. `values` holds only fields that were saved; `not_found`
 * names fields the model could not support (or the provider could not fill).
 */
export interface AutofillRowResult {
  id: string;
  values: Record<string, string>;
  not_found: string[];
}

export interface AutofillResponse {
  results: AutofillRowResult[];
}

/**
 * The most ids one request may carry; the client chunks larger selections.
 * It is the number of rows worked at once, so every row in a request has the
 * whole request's time for its email lookup.
 */
export const AUTOFILL_MAX_IDS = 3;
