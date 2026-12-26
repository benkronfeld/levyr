/**
 * Builds the Engagement tab's per-contact message list: the opener and any
 * follow-ups, with subject and body. Client-safe: pure, no server-only imports.
 *
 * A sent row stores the exact content Gmail accepted, so it is shown as-is.
 * Scheduled and sending rows have no snapshot (rendering happens at send time),
 * so they are rendered here with the same pure functions the wizard preview and
 * the send path use — subject inheritance for a blank-subject follow-up and
 * per-recipient overrides included.
 */

import { formatEmailHtml } from "@/lib/email/html";
import { stripQuotedReplyHtml } from "@/lib/inbox/quoted-reply";
import { renderEmail } from "@/lib/engine/render";
import { inheritedSubjectForStep } from "@/lib/sequences/preview-base";
import {
  overrideKey,
  type StepOverrideValue,
} from "@/lib/sequences/overrides";
import { templateBodyText } from "@/lib/templates/body";
import type { EngagementMessage, EngagementMessageStatus } from "./types";

export interface EngagementStepInput {
  id: string;
  position: number;
  template_id: string | null;
  subject_override: string | null;
  body_override: string | null;
}

export interface EngagementTemplateInput {
  id: string;
  subject: string | null;
  body: string | null;
}

export interface EngagementMessageInput {
  id: string;
  step_id: string;
  status: string;
  scheduled_at: string | null;
  sent_at: string | null;
  rendered_subject: string | null;
  rendered_body: string | null;
  rendered_body_text: string | null;
}

export interface EngagementLeadInput {
  id: string;
  full_name: string | null;
  company: string | null;
  job_title: string | null;
}

const STATUSES: readonly EngagementMessageStatus[] = [
  "scheduled",
  "sending",
  "sent",
  "failed",
  "cancelled",
];

function statusOf(value: string): EngagementMessageStatus {
  return STATUSES.find((status) => status === value) ?? "failed";
}

function nonBlank(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function stepLabel(position: number): string {
  return position === 0 ? "Opener" : `Follow-up ${position}`;
}

/** Visible text of an HTML body, or null when it has none. */
function bodyText(html: string | null): string | null {
  const text = html === null ? "" : templateBodyText(html);
  return text === "" ? null : text;
}

/**
 * One entry per sequence step, ordered by position: the messages the
 * enrollment has plus later steps that have not been queued yet (a follow-up
 * row is created only after the previous step sends). Those later steps are
 * "upcoming" on an active enrollment; on a stopped, replied, or completed one
 * they will never send, so they read as "cancelled". Their content is rendered
 * like a scheduled message so the whole sequence plan can be reviewed.
 */
export function buildEngagementMessages(input: {
  steps: readonly EngagementStepInput[];
  templates: readonly EngagementTemplateInput[];
  messages: readonly EngagementMessageInput[];
  overrides: ReadonlyMap<string, StepOverrideValue>;
  lead: EngagementLeadInput;
  /** False once the enrollment stopped, replied, bounced, or completed. */
  enrollmentActive: boolean;
  /** The sending mailbox's signature, so previews match the real message. */
  signatureHtml?: string | null;
}): EngagementMessage[] {
  const templateById = new Map(
    input.templates.map((template) => [template.id, template]),
  );
  const messageByStep = new Map(
    input.messages.map((message) => [message.step_id, message]),
  );
  const steps = [...input.steps].sort((a, b) => a.position - b.position);

  const result: EngagementMessage[] = [];
  // The last subject actually used, so a subjectless follow-up inherits it.
  let previousSubject: string | null = null;

  for (const step of steps) {
    const row = messageByStep.get(step.id);
    const status: EngagementMessageStatus =
      row === undefined
        ? input.enrollmentActive
          ? "upcoming"
          : "cancelled"
        : statusOf(row.status);
    const template =
      step.template_id === null
        ? null
        : (templateById.get(step.template_id) ?? null);
    const override = input.overrides.get(
      overrideKey(step.position, input.lead.id),
    );

    const storedSubject = nonBlank(row?.rendered_subject);
    const storedHtml = nonBlank(row?.rendered_body);
    const storedText = nonBlank(row?.rendered_body_text);
    // Reconciliation can store blank snapshots; only use a complete one.
    const useStored =
      status === "sent" &&
      storedSubject !== null &&
      (storedHtml !== null || storedText !== null);

    let subject: string;
    let html: string | null;
    let text: string | null;

    if (useStored) {
      subject = storedSubject;
      // A sent follow-up carries the earlier emails quoted; this list already shows them.
      html = storedHtml === null ? null : stripQuotedReplyHtml(storedHtml);
      text = storedText ?? bodyText(storedHtml);
    } else {
      const inherited = inheritedSubjectForStep({
        templateSubject: template?.subject ?? null,
        stepSubjectOverride: step.subject_override,
        previousSubject,
      });

      try {
        const rendered = renderEmail({
          subject: inherited,
          bodyHtml: template?.body ?? null,
          lead: {
            full_name: input.lead.full_name,
            company: input.lead.company,
            job_title: input.lead.job_title,
          },
          // A recipient override wins per field over the step override.
          subjectOverride: override?.subject ?? step.subject_override,
          bodyOverride: override?.body ?? step.body_override,
          pixelUrl: null,
          signatureHtml: input.signatureHtml ?? null,
        });
        subject = rendered.subject;
        // Match the sent snapshot's document styling so a queued step and a
        // sent one read the same in the panel; derive text before wrapping so
        // the style block never leaks into it.
        const renderedHtml = nonBlank(rendered.html);
        html = renderedHtml === null ? null : formatEmailHtml(renderedHtml);
        text = nonBlank(rendered.text) ?? bodyText(renderedHtml);
      } catch {
        // The step cannot render on its own (missing subject or body source).
        // Keep whatever snapshot exists rather than failing the whole list.
        subject = storedSubject ?? inherited ?? "";
        html = storedHtml;
        text = storedText ?? bodyText(storedHtml);
      }
    }

    if (subject.trim() !== "") previousSubject = subject;

    result.push({
      // A not-yet-created step has no message row; its step id keys the row.
      id: row?.id ?? `step-${step.id}`,
      position: step.position,
      label: stepLabel(step.position),
      status,
      subject,
      html,
      text,
      scheduledAt: row?.scheduled_at ?? null,
      sentAt: row?.sent_at ?? null,
    });
  }

  return result;
}
