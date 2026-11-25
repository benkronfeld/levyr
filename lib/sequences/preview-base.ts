/**
 * Base rendering for the wizard preview: the step as it renders without the
 * recipient's override. The client compares its drafts to these values and
 * stores null (inherit) for anything unchanged.
 *
 * A step can fail to render whole while a recipient override repairs it. Each
 * field is therefore computed independently on failure, so a broken subject
 * cannot blank the body base and freeze the body (and vice versa). An empty
 * field means that part has no base and the client keeps its draft.
 */

import { renderEmail, type RenderedEmail } from "@/lib/engine/render";
import { hasSubjectSource } from "@/lib/engine/thread";
import type { TemplateSampleLead } from "@/lib/templates/types";

export interface PreviewBaseInput {
  /** Template subject; null when the step has no template subject. */
  subject: string | null;
  bodyHtml: string | null;
  lead: TemplateSampleLead;
  /** Step-level overrides only; never the recipient's. */
  subjectOverride: string | null;
  bodyOverride: string | null;
}

export interface PreviewBase {
  subject: string;
  html: string;
}

const PLACEHOLDER_SUBJECT = "Preview";
const PLACEHOLDER_BODY = "<p>Preview</p>";

/**
 * The subject a step renders from: its own template/step subject, or for a
 * subjectless follow-up the previous email's subject. A recipient override
 * never decides this — it wins at render time, but the base render and the
 * threading decision must still use the step's own source.
 */
export function inheritedSubjectForStep(input: {
  templateSubject: string | null;
  stepSubjectOverride: string | null;
  previousSubject: string | null;
}): string | null {
  const stepOverride = input.stepSubjectOverride;
  const hasOwnSubject = hasSubjectSource({
    templateSubject: input.templateSubject,
    subjectOverride: stepOverride,
  });
  if (!hasOwnSubject) return input.previousSubject;

  // The renderer receives the step override separately as an override; this
  // is its subject slot, which must never be blank.
  return stepOverride !== null && stepOverride.trim() !== ""
    ? stepOverride
    : input.templateSubject;
}

function render(
  input: PreviewBaseInput & {
    subject?: string | null;
    subjectOverride?: string | null;
    bodyOverride?: string | null;
  },
): RenderedEmail {
  return renderEmail({
    subject: input.subject,
    bodyHtml: input.bodyHtml,
    lead: input.lead,
    subjectOverride: input.subjectOverride,
    bodyOverride: input.bodyOverride,
    pixelUrl: null,
  });
}

export function renderPreviewBase(input: PreviewBaseInput): PreviewBase {
  try {
    const rendered = render(input);
    return { subject: rendered.subject, html: rendered.html };
  } catch {
    // The step does not render whole without the recipient's override. Fall
    // through to compute each field on its own.
  }

  let subject = "";
  try {
    // Keep the subject source; force a valid body.
    subject = render({ ...input, bodyOverride: PLACEHOLDER_BODY }).subject;
  } catch {
    // No subject base.
  }

  let html = "";
  try {
    // Keep the body source; force a valid subject.
    html = render({
      ...input,
      subject: PLACEHOLDER_SUBJECT,
      subjectOverride: null,
    }).html;
  } catch {
    // No body base.
  }

  return { subject, html };
}
