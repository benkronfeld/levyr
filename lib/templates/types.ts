/**
 * Template shapes shared by the editor, route handlers, and repositories.
 * Client-safe: no server-only imports.
 */

/** The six attributes a template may interpolate. */
export type TemplateAttribute =
  | "first_name"
  | "last_name"
  | "full_name"
  | "company"
  | "job_title"
  | "website";

export interface TemplateOpenRate {
  sent: number;
  opened: number;
  /** Fraction 0..1, or null when nothing has been sent with the template. */
  rate: number | null;
}

export interface TemplateRow {
  id: string;
  name: string;
  /** Null when the template is for follow-ups that reply in the same thread. */
  subject: string | null;
  body: string;
  /** Nullable in the DB: created_at has a default but no NOT NULL. */
  created_at: string | null;
  open_rate: TemplateOpenRate;
}

/** Values used to render a preview. Every field is optional. */
export interface TemplateSampleLead {
  full_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  company?: string | null;
  job_title?: string | null;
  website?: string | null;
}

export type TemplateField = "subject" | "body";

export type UnresolvedReason = "missing_value" | "unknown_attribute";

export interface UnresolvedAttribute {
  field: TemplateField;
  /** Normalized attribute name, e.g. "job_title". */
  attribute: string;
  /** First raw token seen, e.g. "{{job_title}}". */
  token: string;
  reason: UnresolvedReason;
  count: number;
}

export interface TemplatePreviewResult {
  subject: string;
  body: string;
  unresolved: UnresolvedAttribute[];
}
