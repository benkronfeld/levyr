import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { RenderError, renderEmail } from "@/lib/engine/render";
import { classifyAudience } from "@/lib/sequences/audience";
import { overrideKey } from "@/lib/sequences/overrides";
import {
  inheritedSubjectForStep,
  renderPreviewBase,
} from "@/lib/sequences/preview-base";
import {
  PREVIEW_LEAD_CAP,
  PREVIEW_RENDER_CAP,
  PREVIEW_STEP_CAP,
  sequencePreviewSchema,
} from "@/lib/sequences/schema";
import type {
  AudienceLead,
  PreviewEmail,
  PreviewStep,
  SequencePreview,
} from "@/lib/sequences/types";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import {
  getSequenceDetail,
  loadAudienceByLeadIds,
  loadAudienceSignals,
  loadStepOverrides,
} from "@/lib/supabase/sequences";
import { listTemplates } from "@/lib/supabase/templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();

interface SequencePreviewRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

function stepLabel(position: number): string {
  return position === 0 ? "Opener" : `Follow-up ${position}`;
}

/** Only the renderer's lead fields; the plain lead's email is not used. */
function renderLead(lead: AudienceLead) {
  return {
    full_name: lead.full_name,
    company: lead.company,
    job_title: lead.job_title,
  };
}

/**
 * POST /api/sequences/:id/preview — renders every step for the eligible leads.
 *
 * Caps: at most `PREVIEW_LEAD_CAP` leads, `PREVIEW_STEP_CAP` steps, and
 * `PREVIEW_RENDER_CAP` total renders. Blocked leads are never
 * rendered. There is no tracking pixel in a preview.
 */
export async function POST(
  request: Request,
  context: SequencePreviewRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("sequence_not_found", 404);
  }

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = sequencePreviewSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const detail = await getSequenceDetail(id);
    if (detail === null) return apiError("sequence_not_found", 404);
    if (detail.steps.length === 0) {
      return apiError("sequence_no_steps", 400);
    }

    const now = new Date();
    const audience = await loadAudienceByLeadIds(parsed.data.lead_ids);
    const signals = await loadAudienceSignals(
      audience.map((lead) => lead.id),
      now,
    );
    const classification = classifyAudience(audience, signals, now);

    const eligibleLeads = [
      ...classification.buckets.included.map((entry) => entry.lead),
      ...classification.buckets.warned.map((entry) => entry.lead),
    ];
    if (eligibleLeads.length === 0) {
      return apiError("no_eligible_leads", 400, { ...classification });
    }

    const templates = await listTemplates({ withRates: false });
    const templateById = new Map(templates.map((template) => [template.id, template]));

    const leads = eligibleLeads.slice(0, PREVIEW_LEAD_CAP);
    const overrides = await loadStepOverrides(
      id,
      leads.map((lead) => lead.id),
    );
    const stepRows = detail.steps.slice(0, PREVIEW_STEP_CAP);
    const truncation = {
      leads: eligibleLeads.length > PREVIEW_LEAD_CAP,
      steps: detail.steps.length > PREVIEW_STEP_CAP,
      renders: false,
    };

    const emails: PreviewEmail[] = [];
    // The last subject that rendered successfully for each lead, so a blank
    // follow-up subject previews the reply subject instead of failing.
    const lastSubjectByLead = new Map<string, string>();
    let renderCount = 0;

    renderLoop: for (const lead of leads) {
      for (const step of stepRows) {
        if (renderCount >= PREVIEW_RENDER_CAP) {
          truncation.renders = true;
          break renderLoop;
        }
        renderCount += 1;

        const template =
          step.template_id === null
            ? null
            : (templateById.get(step.template_id) ?? null);
        const override = overrides.get(overrideKey(step.position, lead.id));
        // A recipient override wins per field over the step override.
        const subjectOverride = override?.subject ?? step.subject_override;
        const templateSubject = template?.subject ?? null;
        const common = {
          lead_id: lead.id,
          lead_full_name: lead.full_name,
          lead_email: lead.email ?? "",
          step_position: step.position,
          overridden: override !== undefined,
        };
        // A blank follow-up subject reuses the lead's previous subject,
        // matching the send path's reply-in-thread behavior. The step's own
        // source decides; a recipient override never changes the base.
        const inheritedSubject = inheritedSubjectForStep({
          templateSubject,
          stepSubjectOverride: step.subject_override,
          previousSubject: lastSubjectByLead.get(lead.id) ?? null,
        });

        try {
          const rendered = renderEmail({
            subject: inheritedSubject,
            bodyHtml: template?.body ?? null,
            lead: renderLead(lead),
            subjectOverride,
            bodyOverride: override?.body ?? step.body_override,
            // Previews never carry a tracking pixel.
            pixelUrl: null,
          });

          // The same step without this recipient's override: the client stores
          // null (inherit) for any field still equal to it, so editing one
          // field does not freeze the other.
          let baseSubject = rendered.subject;
          let baseHtml = rendered.html;
          if (override !== undefined) {
            // The step without this recipient's override. Each field is
            // computed independently when the step needs the override to
            // render, so a repair never freezes the other field.
            const base = renderPreviewBase({
              subject: inheritedSubject,
              bodyHtml: template?.body ?? null,
              lead: renderLead(lead),
              subjectOverride: step.subject_override,
              bodyOverride: step.body_override,
            });
            baseSubject = base.subject;
            baseHtml = base.html;
          }

          lastSubjectByLead.set(lead.id, rendered.subject);
          emails.push({
            ...common,
            base_subject: baseSubject,
            base_html: baseHtml,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
            unresolved: rendered.unresolved,
            error: null,
          });
        } catch (error) {
          if (!(error instanceof RenderError)) {
            // A crash, not a content problem: keep the trace, which names code
            // and not the recipient.
            console.error(
              "preview render crashed:",
              error instanceof Error ? error.stack : "unknown_error",
            );
          }
          emails.push({
            ...common,
            base_subject: "",
            base_html: "",
            subject: "",
            html: "",
            text: "",
            unresolved: [],
            error: error instanceof RenderError ? error.code : "render_failed",
          });
        }
      }
    }

    const steps: PreviewStep[] = stepRows.map((step) => ({
      position: step.position,
      label: stepLabel(step.position),
      template_name: step.template_name,
      days_after_previous: step.days_after_previous,
      custom:
        step.subject_override !== null || step.body_override !== null,
    }));

    const preview: SequencePreview = {
      steps,
      emails,
      truncated:
        truncation.leads || truncation.steps || truncation.renders,
      truncation,
    };

    return json({ preview });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("POST /api/sequences/:id/preview", error);
    return apiError("internal_error", 500);
  }
}
