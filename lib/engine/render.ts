/**
 * Pure email rendering for the send path. Client-safe: no server-only imports.
 *
 * Only interpolated attribute VALUES are escaped for the HTML part; authored
 * HTML and `{{attribute|fallback}}` fallbacks are trusted and pass through
 * untouched. The subject is a single line: attribute values are rendered raw,
 * then CR/LF-stripped, whitespace-collapsed, trimmed, and capped.
 */

import { emailHtmlToText } from "@/lib/email/text";
import { appendSignatureHtml, signatureText } from "@/lib/engine/signature";
import { hasTemplateBodyContent } from "@/lib/templates/body";
import { renderTemplateText, resolveAttributes } from "@/lib/templates/render";
import type {
  TemplateAttribute,
  TemplateSampleLead,
  UnresolvedAttribute,
} from "@/lib/templates/types";

export const SUBJECT_MAX_LENGTH = 250;

export type RenderErrorCode = "missing_content" | "empty_subject" | "empty_body";

export class RenderError extends Error {
  readonly code: RenderErrorCode;

  constructor(code: RenderErrorCode, message?: string) {
    super(message ?? code);
    this.name = "RenderError";
    this.code = code;
  }
}

export interface RenderEmailInput {
  /** Template subject; null when the step has no template. */
  subject: string | null;
  /** Template HTML body; null when the step has no template. */
  bodyHtml: string | null;
  lead: TemplateSampleLead;
  /** Non-empty override wins over the template subject. */
  subjectOverride?: string | null;
  /** Non-empty override wins over the template body. */
  bodyOverride?: string | null;
  /** Absolute pixel URL; no image is appended when absent. */
  pixelUrl?: string | null;
  /** Absolute opt-out URL; no unsubscribe line is appended when absent. */
  optOutUrl?: string | null;
  /** The sending mailbox's HTML signature; nothing is appended when absent. */
  signatureHtml?: string | null;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  unresolved: UnresolvedAttribute[];
}

function nonBlank(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  return value.trim() === "" ? null : value;
}

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (match) => HTML_ESCAPES[match] ?? match);
}

function escapeAttributes(
  attributes: Record<TemplateAttribute, string>,
): Record<TemplateAttribute, string> {
  return {
    first_name: escapeHtml(attributes.first_name),
    last_name: escapeHtml(attributes.last_name),
    full_name: escapeHtml(attributes.full_name),
    company: escapeHtml(attributes.company),
    job_title: escapeHtml(attributes.job_title),
    website: escapeHtml(attributes.website),
  };
}

/** Single-line subject cleanup: no CR/LF, one space between words, 250 max. */
function cleanSubject(value: string): string {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, SUBJECT_MAX_LENGTH);
}

function pixelTag(pixelUrl: string): string {
  return `<img src="${pixelUrl}" width="1" height="1" alt="" style="display:none" />`;
}

const OPT_OUT_LEAD = "Don't want these emails?";

/**
 * The unsubscribe footer appended to the HTML body when a sequence turns the
 * opt-out line on. Muted and small so it never competes with the message; the
 * link is escaped because it is interpolated into an attribute.
 */
function optOutHtml(optOutUrl: string): string {
  const href = escapeHtml(optOutUrl);
  return (
    `<p style="margin-top:24px;font-size:12px;color:#6b7280">` +
    `${OPT_OUT_LEAD} <a href="${href}" style="color:#6b7280">Unsubscribe</a>.` +
    `</p>`
  );
}

/** The matching plain-text footer; carries the URL so it survives text clients. */
function optOutText(optOutUrl: string): string {
  return `${OPT_OUT_LEAD} Unsubscribe: ${optOutUrl}`;
}

/**
 * Renders the subject, HTML body, and plain-text alternative for one lead.
 *
 * @throws RenderError `missing_content` when neither a template nor an override
 *   supplies a subject or body; `empty_subject`/`empty_body` when the chosen
 *   source renders blank.
 */
export function renderEmail(input: RenderEmailInput): RenderedEmail {
  const subjectTemplate = nonBlank(input.subject);
  const subjectOverride = nonBlank(input.subjectOverride);
  const bodyTemplate = nonBlank(input.bodyHtml);
  const bodyOverride = nonBlank(input.bodyOverride);

  if (
    subjectTemplate === null &&
    subjectOverride === null &&
    bodyTemplate === null &&
    bodyOverride === null
  ) {
    throw new RenderError(
      "missing_content",
      "The step has no template subject/body and no override.",
    );
  }

  const subjectSource = subjectOverride ?? subjectTemplate;
  const bodySource = bodyOverride ?? bodyTemplate;

  if (subjectSource === null) {
    throw new RenderError("empty_subject", "The step has no subject.");
  }
  if (bodySource === null) {
    throw new RenderError("empty_body", "The step has no body.");
  }

  const attributes = resolveAttributes(input.lead);

  const renderedSubject = renderTemplateText(subjectSource, attributes, "subject");
  const subject = cleanSubject(renderedSubject.text);
  if (subject === "") {
    throw new RenderError("empty_subject", "The subject renders empty.");
  }

  // Escape BEFORE interpolation so only attribute values are escaped; the
  // authored markup and any printed fallback stay exactly as written.
  const renderedBody = renderTemplateText(
    bodySource,
    escapeAttributes(attributes),
    "body",
  );
  const bodyHtml = renderedBody.text;

  if (!hasTemplateBodyContent(bodyHtml)) {
    throw new RenderError("empty_body", "The body renders empty.");
  }

  // Plain text comes from the rendered HTML, before the tracking pixel exists.
  // It keeps paragraph and list breaks so a text-only client still sees the
  // message's shape. The HTML itself stays a bare fragment here: the wizard
  // preview edits it and the send path adds the email document styling.
  const text = emailHtmlToText(bodyHtml);

  // The mailbox signature sits after the message and before the opt-out
  // footer; both parts carry it so a text-only client sees it too.
  const htmlWithSignature = appendSignatureHtml(bodyHtml, input.signatureHtml);
  const plainSignature = signatureText(input.signatureHtml);
  const textWithSignature =
    plainSignature === null ? text : `${text}\n\n${plainSignature}`;

  // The opt-out footer goes last in both parts; the pixel stays after it.
  const optOut = nonBlank(input.optOutUrl);
  const htmlWithOptOut =
    optOut === null
      ? htmlWithSignature
      : `${htmlWithSignature}${optOutHtml(optOut)}`;
  const textWithOptOut =
    optOut === null
      ? textWithSignature
      : `${textWithSignature}\n\n${optOutText(optOut)}`;

  const pixel = nonBlank(input.pixelUrl);
  const html =
    pixel === null ? htmlWithOptOut : `${htmlWithOptOut}${pixelTag(pixel)}`;

  return {
    subject,
    html,
    text: textWithOptOut,
    unresolved: [...renderedSubject.unresolved, ...renderedBody.unresolved],
  };
}
