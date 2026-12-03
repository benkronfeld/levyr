/**
 * Pure `{{attribute|fallback}}` renderer shared by the editor preview and the
 * preview API. Client-safe: no server-only imports.
 *
 * Scanning uses indexOf rather than a regex, so it is linear, never
 * backtracks, and treats unclosed `{{` or a stray `}}` as literal text.
 */

import type {
  TemplateAttribute,
  TemplateField,
  TemplatePreviewResult,
  TemplateSampleLead,
  UnresolvedAttribute,
  UnresolvedReason,
} from "./types";

export const TEMPLATE_ATTRIBUTES = [
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
  { key: "full_name", label: "Full name" },
  { key: "company", label: "Company" },
  { key: "job_title", label: "Job title" },
  { key: "website", label: "Website" },
] as const satisfies readonly { key: TemplateAttribute; label: string }[];

const ATTRIBUTE_KEYS: ReadonlySet<string> = new Set(
  TEMPLATE_ATTRIBUTES.map((attribute) => attribute.key),
);

function isTemplateAttribute(value: string): value is TemplateAttribute {
  return ATTRIBUTE_KEYS.has(value);
}

function clean(value: string | null | undefined): string {
  return (value ?? "").trim();
}

/**
 * Splits a full name into first token and remainder. "Mary Jane Watson"
 * becomes "Mary" / "Jane Watson"; a single token gives an empty last name.
 */
export function deriveNameParts(fullName: string): {
  first: string;
  last: string;
} {
  const trimmed = fullName.trim();
  if (trimmed === "") return { first: "", last: "" };

  const [first, ...rest] = trimmed.split(/\s+/);
  return { first, last: rest.join(" ") };
}

/** Resolves all six attributes for a lead, deriving name parts when absent. */
export function resolveAttributes(
  lead: TemplateSampleLead,
): Record<TemplateAttribute, string> {
  const explicitFirst = clean(lead.first_name);
  const explicitLast = clean(lead.last_name);
  const explicitFull = clean(lead.full_name);
  const derived = deriveNameParts(explicitFull);

  const first_name = explicitFirst || derived.first;
  const last_name = explicitLast || derived.last;
  const full_name =
    explicitFull || [first_name, last_name].filter(Boolean).join(" ");

  return {
    first_name,
    last_name,
    full_name,
    company: clean(lead.company),
    job_title: clean(lead.job_title),
    website: clean(lead.website),
  };
}

/**
 * Renders one field (subject or body).
 *
 * Token rules:
 * - Split the inner text on the first `|` only; everything after it is the
 *   fallback, so `{{a|b|c}}` falls back to "b|c".
 * - Attribute names are trimmed and matched case-insensitively.
 * - A known attribute with an empty value uses the fallback when present and
 *   is flagged `missing_value` when not.
 * - An unknown attribute renders its fallback (or nothing) and is always
 *   flagged `unknown_attribute`.
 * - A raw token is never emitted into the rendered text.
 */
export function renderTemplateText(
  text: string,
  attributes: Readonly<Record<TemplateAttribute, string>>,
  field: TemplateField,
): { text: string; unresolved: UnresolvedAttribute[] } {
  let output = "";
  const unresolved: UnresolvedAttribute[] = [];
  const seen = new Map<string, UnresolvedAttribute>();

  let cursor = 0;
  while (cursor < text.length) {
    const open = text.indexOf("{{", cursor);
    if (open === -1) {
      output += text.slice(cursor);
      break;
    }

    const close = text.indexOf("}}", open + 2);
    if (close === -1) {
      // Unclosed "{{": the remainder is literal text.
      output += text.slice(cursor);
      break;
    }

    output += text.slice(cursor, open);

    const token = text.slice(open, close + 2);
    const inner = text.slice(open + 2, close);
    const pipe = inner.indexOf("|");
    const rawAttribute = pipe === -1 ? inner : inner.slice(0, pipe);
    const rawFallback = pipe === -1 ? "" : inner.slice(pipe + 1);

    const attribute = rawAttribute.trim().toLowerCase();
    const fallback = rawFallback.trim();
    // A fallback containing braces could reassemble a raw token in the output,
    // so it is treated as absent (the token is then flagged instead).
    const hasFallback = fallback !== "" && !/[{}]/.test(fallback);

    let replacement = "";
    let reason: UnresolvedReason | null = null;

    if (isTemplateAttribute(attribute)) {
      const value = (attributes[attribute] ?? "").trim();
      if (value !== "") {
        replacement = value;
      } else if (hasFallback) {
        replacement = fallback;
      } else {
        reason = "missing_value";
      }
    } else {
      replacement = hasFallback ? fallback : "";
      reason = "unknown_attribute";
    }

    output += replacement;

    if (reason !== null) {
      const key = `${field}|${attribute}|${reason}`;
      const existing = seen.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        const entry: UnresolvedAttribute = {
          field,
          attribute,
          token,
          reason,
          count: 1,
        };
        seen.set(key, entry);
        unresolved.push(entry);
      }
    }

    cursor = close + 2;
  }

  return { text: output, unresolved };
}

/**
 * The ordered raw `{{...}}` tokens in a field. Uses the same linear scan as the
 * renderer, so an unclosed `{{` is literal text and a `}}` never starts one.
 * Used to prove a rewrite kept every token; never re-implements token syntax.
 */
export function scanTemplateTokens(text: string): string[] {
  const tokens: string[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const open = text.indexOf("{{", cursor);
    if (open === -1) break;

    const close = text.indexOf("}}", open + 2);
    if (close === -1) break;

    tokens.push(text.slice(open, close + 2));
    cursor = close + 2;
  }

  return tokens;
}

/** Renders subject and body against one lead; subject flags come first. */
export function renderTemplate(input: {
  subject: string;
  body: string;
  lead: TemplateSampleLead;
}): TemplatePreviewResult {
  const attributes = resolveAttributes(input.lead);
  const subject = renderTemplateText(input.subject, attributes, "subject");
  const body = renderTemplateText(input.body, attributes, "body");

  return {
    subject: subject.text,
    body: body.text,
    unresolved: [...subject.unresolved, ...body.unresolved],
  };
}
