/**
 * The sequence and inbox APIs over the demo store. Sending is simulated: a
 * launch marks each opener sent at once and schedules the next step. Nothing
 * leaves the tab.
 */

import type { ZodType } from "zod";

import { formatEmailHtml } from "@/lib/email/html";
import { RenderError, renderEmail } from "@/lib/engine/render";
import { appendSignatureHtml } from "@/lib/engine/signature";
import { nextValidSendTime } from "@/lib/engine/time-window";
import {
  buildReplyOptions,
  matchesShownRecipients,
  resolveReplyRecipients,
} from "@/lib/inbox/recipients";
import { replyHtmlToText } from "@/lib/inbox/reply-text";
import { replyBodySchema } from "@/lib/inbox/schema";
import type { ThreadMessageView, ThreadView } from "@/lib/inbox/types";
import { classifyAudience } from "@/lib/sequences/audience";
import { blankOverride, overrideKey } from "@/lib/sequences/overrides";
import {
  inheritedSubjectForStep,
  renderPreviewBase,
} from "@/lib/sequences/preview-base";
import {
  PREVIEW_LEAD_CAP,
  PREVIEW_RENDER_CAP,
  PREVIEW_STEP_CAP,
  sequenceAudienceSchema,
  sequenceCreateSchema,
  sequenceLaunchSchema,
  sequencePreviewSchema,
  sequenceRecipientOverrideSchema,
  sequenceStepsSchema,
  sequenceUpdateSchema,
  windowOrderIsValid,
} from "@/lib/sequences/schema";
import type {
  AudienceLead,
  PreviewEmail,
  SequencePreview,
  SequenceRow,
  SequenceStepRow,
} from "@/lib/sequences/types";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

import {
  demoAudienceLead,
  demoAudienceSignals,
  demoEnrollmentPreviews,
  demoInboxReplies,
  demoOverrides,
  demoSequenceDetail,
  demoSequenceRows,
  demoUnreadCount,
} from "../outreach-data";
import {
  demoError,
  demoJson,
  type DemoRequest,
  type DemoRoute,
} from "../router";
import { getDemoState, updateDemoState } from "../store";
import type { DemoState } from "../types";

/** An error response thrown from inside a store update, so nothing is kept. */
class Rejected extends Error {
  constructor(readonly response: Response) {
    super("rejected");
  }
}

function reject(
  code: string,
  status: number,
  extra?: Parameters<typeof demoError>[2],
): never {
  throw new Rejected(demoError(code, status, extra));
}

function route(
  method: DemoRoute["method"],
  path: string,
  handle: (request: DemoRequest) => Response,
): DemoRoute {
  return {
    method,
    pattern: new RegExp(`^${path}$`),
    handle: (request) => {
      try {
        return handle(request);
      } catch (error) {
        if (error instanceof Rejected) return error.response;
        if (error instanceof DataError) {
          return demoError(error.code, statusForDataError(error.code));
        }
        return demoError("internal_error", 500);
      }
    },
  };
}

/** Same field keys and messages as `fieldErrors` in `lib/api/responses.ts`. */
function parse<T>(
  schema: ZodType<T>,
  body: unknown,
  code = "invalid_request",
): T {
  if (body === null) {
    reject(code, 400, { field_errors: { body: "Send a JSON body." } });
  }
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;

  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (key !== undefined) fields[String(key)] ??= issue.message;
  }
  reject(code, 400, { field_errors: fields });
}

function findSequence(state: DemoState, id: string): SequenceRow {
  const sequence = state.sequences.find((row) => row.id === id);
  if (sequence === undefined) reject("sequence_not_found", 404);
  return sequence;
}

function findDraft(state: DemoState, id: string): SequenceRow {
  const sequence = findSequence(state, id);
  if (sequence.status !== "draft") throw new DataError("sequence_not_draft");
  return sequence;
}

function stepsOf(state: DemoState, sequenceId: string): SequenceStepRow[] {
  return state.steps
    .filter((step) => step.sequence_id === sequenceId)
    .sort((a, b) => a.position - b.position);
}

function audienceByLeadIds(
  state: DemoState,
  leadIds: readonly string[],
): AudienceLead[] {
  return [...new Set(leadIds)].map((id) => {
    const lead = state.leads.find((row) => row.id === id);
    if (lead === undefined) throw new DataError("invalid_audience");
    return demoAudienceLead(lead);
  });
}

/** The opener must have a subject of its own, from itself or its template. */
function assertOpenerSubject(
  state: DemoState,
  opener: { template_id?: string | null; subject_override?: string | null },
): void {
  if ((opener.subject_override ?? "").trim() !== "") return;
  const template = state.templates.find((t) => t.id === opener.template_id);
  if (template !== undefined && (template.subject ?? "").trim() === "") {
    throw new DataError("invalid_steps");
  }
}

/** Creates step 0 as sent and, when there is one, step 1 as scheduled. */
function enrol(
  state: DemoState,
  sequence: SequenceRow,
  steps: readonly SequenceStepRow[],
  lead: AudienceLead,
  now: Date,
): void {
  const enrollmentId = crypto.randomUUID();
  const mailbox = state.mailboxes.find((m) => m.id === sequence.mailbox_id)!;
  const overrides = demoOverrides(state, sequence.id);
  const opener = steps[0];
  const template = state.templates.find((t) => t.id === opener.template_id);
  const override = overrides.get(overrideKey(opener.position, lead.id));
  const base = {
    enrollment_id: enrollmentId,
    sequence_id: sequence.id,
    mailbox_id: mailbox.id,
    to_email: lead.email ?? "",
  };
  const enrollment: DemoState["enrollments"][number] = {
    id: enrollmentId,
    sequence_id: sequence.id,
    lead_id: lead.id,
    status: "active",
  };
  state.enrollments.push(enrollment);

  try {
    const rendered = renderEmail({
      subject: template?.subject ?? null,
      bodyHtml: template?.body ?? null,
      lead,
      subjectOverride: override?.subject ?? opener.subject_override,
      bodyOverride: override?.body ?? opener.body_override,
      signatureHtml: mailbox.signature,
    });
    const messageId = crypto.randomUUID();
    const threadId = `demo-${messageId}`;
    const html = formatEmailHtml(rendered.html);
    state.messages.push({
      ...base,
      id: messageId,
      step_position: 0,
      status: "sent",
      scheduled_at: now.toISOString(),
      sent_at: now.toISOString(),
      subject: rendered.subject,
      html,
      text: rendered.text,
      thread_id: threadId,
      error: null,
    });
    state.threads.push({
      threadId,
      subject: rendered.subject,
      mailboxAddress: mailbox.address,
      recipient: { name: lead.full_name, email: lead.email ?? "" },
      messages: [
        {
          id: messageId,
          from: mailbox.address,
          fromEmail: mailbox.address,
          to: lead.email ?? "",
          subject: rendered.subject,
          date: now.toISOString(),
          text: rendered.text,
          html,
          isOwn: true,
        },
      ],
    });
  } catch (error) {
    if (!(error instanceof RenderError)) throw error;
    enrollment.status = "stopped";
    state.messages.push({
      ...base,
      id: crypto.randomUUID(),
      step_position: 0,
      status: "failed",
      scheduled_at: now.toISOString(),
      sent_at: null,
      subject: "",
      html: "",
      text: "",
      thread_id: null,
      error: "render_failed",
    });
    return;
  }

  const next = steps[1];
  if (next === undefined) {
    enrollment.status = "completed";
    return;
  }
  const scheduledAt = nextValidSendTime(
    new Date(now.getTime() + next.days_after_previous * 86_400_000),
    {
      timezone: sequence.timezone,
      windowDays: sequence.window_days,
      windowStart: sequence.window_start,
      windowEnd: sequence.window_end,
    },
    now,
  );
  state.messages.push({
    ...base,
    id: crypto.randomUUID(),
    step_position: next.position,
    status: "scheduled",
    scheduled_at: scheduledAt.toISOString(),
    sent_at: null,
    subject: "",
    html: "",
    text: "",
    thread_id: null,
    error: null,
  });
}

function launch({ params, body }: DemoRequest): Response {
  const { lead_ids } = parse(sequenceLaunchSchema, body);
  const now = new Date();

  const response = updateDemoState((state) => {
    const sequence = findSequence(state, params.id);
    const steps = stepsOf(state, sequence.id);
    if (steps.length === 0) reject("sequence_no_steps", 400);
    findDraft(state, sequence.id);

    const classification = classifyAudience(
      audienceByLeadIds(state, lead_ids),
      demoAudienceSignals(state, now),
      now,
    );
    const eligible = [
      ...classification.buckets.included,
      ...classification.buckets.warned,
    ];
    if (eligible.length === 0) {
      throw new Rejected(
        demoJson({ error: "no_eligible_leads", ...classification }, 400),
      );
    }

    if (sequence.mailbox_id === null) {
      throw new DataError("sequence_no_mailbox");
    }
    const mailbox = state.mailboxes.find((m) => m.id === sequence.mailbox_id);
    if (mailbox?.status !== "active") {
      throw new DataError("mailbox_not_active");
    }
    assertOpenerSubject(state, steps[0]);

    const before = state.messages.length;
    for (const entry of eligible) {
      enrol(state, sequence, steps, entry.lead, now);
    }
    sequence.status = state.enrollments.some(
      (e) => e.sequence_id === sequence.id && e.status === "active",
    )
      ? "active"
      : "completed";
    sequence.launched_at = now.toISOString();
    sequence.paused_at = null;

    return {
      result: {
        requested: new Set(lead_ids).size,
        enrolled: eligible.length,
        blocked: classification.counts.blocked,
        warned: classification.counts.warned,
        messages_created: state.messages.length - before,
      },
      sequence,
    };
  });

  return demoJson(response);
}

function preview({ params, body }: DemoRequest): Response {
  const { lead_ids } = parse(sequencePreviewSchema, body);
  const state = getDemoState();
  const detail = demoSequenceDetail(state, params.id);
  if (detail === null) return demoError("sequence_not_found", 404);
  if (detail.steps.length === 0) return demoError("sequence_no_steps", 400);

  const now = new Date();
  const classification = classifyAudience(
    audienceByLeadIds(state, lead_ids),
    demoAudienceSignals(state, now),
    now,
  );
  const eligible = [
    ...classification.buckets.included,
    ...classification.buckets.warned,
  ].map((entry) => entry.lead);
  if (eligible.length === 0) {
    return demoJson({ error: "no_eligible_leads", ...classification }, 400);
  }

  const leads = eligible.slice(0, PREVIEW_LEAD_CAP);
  const overrides = demoOverrides(state, params.id);
  const steps = detail.steps.slice(0, PREVIEW_STEP_CAP);
  const truncation = {
    leads: eligible.length > PREVIEW_LEAD_CAP,
    steps: detail.steps.length > PREVIEW_STEP_CAP,
    renders: leads.length * steps.length > PREVIEW_RENDER_CAP,
  };

  const emails: PreviewEmail[] = [];
  const lastSubject = new Map<string, string>();

  for (const lead of leads) {
    for (const step of steps) {
      if (emails.length >= PREVIEW_RENDER_CAP) break;
      const template = state.templates.find((t) => t.id === step.template_id);
      const override = overrides.get(overrideKey(step.position, lead.id));
      const inherited = inheritedSubjectForStep({
        templateSubject: template?.subject ?? null,
        stepSubjectOverride: step.subject_override,
        previousSubject: lastSubject.get(lead.id) ?? null,
      });
      const source = {
        subject: inherited,
        bodyHtml: template?.body ?? null,
        lead: {
          full_name: lead.full_name,
          company: lead.company,
          job_title: lead.job_title,
        },
      };
      const common = {
        lead_id: lead.id,
        lead_full_name: lead.full_name,
        lead_email: lead.email ?? "",
        step_position: step.position,
        overridden: override !== undefined,
      };

      try {
        const rendered = renderEmail({
          ...source,
          subjectOverride: override?.subject ?? step.subject_override,
          bodyOverride: override?.body ?? step.body_override,
          pixelUrl: null,
        });
        const base =
          override === undefined
            ? rendered
            : renderPreviewBase({
                ...source,
                subjectOverride: step.subject_override,
                bodyOverride: step.body_override,
              });
        lastSubject.set(lead.id, rendered.subject);
        emails.push({
          ...common,
          base_subject: base.subject,
          base_html: base.html,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          unresolved: rendered.unresolved,
          error: null,
        });
      } catch (error) {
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

  const result: SequencePreview = {
    steps: steps.map((step) => ({
      position: step.position,
      label: step.position === 0 ? "Opener" : `Follow-up ${step.position}`,
      template_name: step.template_name,
      days_after_previous: step.days_after_previous,
      custom: step.subject_override !== null || step.body_override !== null,
    })),
    emails,
    truncated: truncation.leads || truncation.steps || truncation.renders,
    truncation,
  };
  return demoJson({ preview: result });
}

/** Draft-only, and only for a lead and step the draft actually has. */
function assertOverrideTarget(
  state: DemoState,
  sequenceId: string,
  stepPosition: number,
  leadId: string,
): void {
  const sequence = findDraft(state, sequenceId);
  if (!sequence.audience_lead_ids.includes(leadId)) {
    throw new DataError("invalid_audience");
  }
  if (!stepsOf(state, sequenceId).some((s) => s.position === stepPosition)) {
    throw new DataError("invalid_steps");
  }
}

function removeOverride(
  state: DemoState,
  sequenceId: string,
  stepPosition: number,
  leadId: string,
): void {
  state.overrides = state.overrides.filter(
    (row) =>
      row.sequence_id !== sequenceId ||
      row.step_position !== stepPosition ||
      row.lead_id !== leadId,
  );
}

function saveSteps({ params, body }: DemoRequest): Response {
  const input = parse(sequenceStepsSchema, body);

  const count = updateDemoState((state) => {
    findDraft(state, params.id);
    for (const step of input.steps) {
      if (
        step.template_id &&
        !state.templates.some((t) => t.id === step.template_id)
      ) {
        throw new DataError("template_not_found");
      }
    }
    assertOpenerSubject(state, input.steps[0]);

    const previousCount = stepsOf(state, params.id).length;
    if (previousCount === input.step_count_before) {
      for (const removed of input.removed_positions ?? []) {
        state.overrides = state.overrides.flatMap((row) => {
          if (row.sequence_id !== params.id) return [row];
          if (row.step_position === removed) return [];
          return row.step_position > removed
            ? [{ ...row, step_position: row.step_position - 1 }]
            : [row];
        });
      }
    }

    state.steps = [
      ...state.steps.filter((step) => step.sequence_id !== params.id),
      ...input.steps.map((step) => ({
        id: crypto.randomUUID(),
        sequence_id: params.id,
        position: step.position,
        template_id: step.template_id || null,
        subject_override: blankOverride(step.subject_override),
        body_override: blankOverride(step.body_override),
        days_after_previous: step.days_after_previous,
      })),
    ];
    state.overrides = state.overrides.filter(
      (row) =>
        row.sequence_id !== params.id || row.step_position < input.steps.length,
    );
    return input.steps.length;
  });

  return demoJson({ count });
}

function setPaused(id: string, paused: boolean): Response {
  const sequence = updateDemoState((state) => {
    const row = findSequence(state, id);
    if (row.status !== "active") throw new DataError("sequence_not_active");
    row.paused_at = paused ? (row.paused_at ?? new Date().toISOString()) : null;
    return row;
  });
  return demoJson({ sequence });
}

function deleteSequence({ params }: DemoRequest): Response {
  updateDemoState((state) => {
    findSequence(state, params.id);
    const messages = state.messages.filter((m) => m.sequence_id === params.id);
    const messageIds = new Set(messages.map((m) => m.id));
    const threadIds = new Set(messages.map((m) => m.thread_id));
    const enrollmentIds = new Set(
      state.enrollments
        .filter((e) => e.sequence_id === params.id)
        .map((e) => e.id),
    );

    state.sequences = state.sequences.filter((s) => s.id !== params.id);
    state.steps = state.steps.filter((s) => s.sequence_id !== params.id);
    state.overrides = state.overrides.filter(
      (o) => o.sequence_id !== params.id,
    );
    state.enrollments = state.enrollments.filter(
      (e) => !enrollmentIds.has(e.id),
    );
    state.messages = state.messages.filter((m) => !messageIds.has(m.id));
    state.events = state.events.filter(
      (e) => !enrollmentIds.has(e.enrollment_id),
    );
    state.threads = state.threads.filter((t) => !threadIds.has(t.threadId));
  });
  return new Response(null, { status: 204 });
}

/** The same recipient rules the live app applies to the Gmail thread. */
function demoReplyOptions(state: DemoState, thread: ThreadView) {
  return buildReplyOptions({
    messages: thread.messages.map((message) => ({
      id: message.id,
      from: message.from,
      to: message.to,
      cc: message.cc,
      messageId: null,
      inReplyTo: null,
      references: null,
      isOwn: message.isOwn,
    })),
    ownAddresses: state.mailboxes.map((mailbox) => mailbox.address),
    fallbackTo: thread.recipient?.email ?? null,
  });
}

function reply({ params, body }: DemoRequest): Response {
  const parsed = replyBodySchema.safeParse(body);
  if (!parsed.success) {
    return demoError("invalid_reply_body", 400, {
      field_errors: { body: "Write a reply first." },
    });
  }

  const messageId = `reply-${parsed.data.client_token}`;
  const response = updateDemoState((state) => {
    const thread = state.threads.find((t) => t.threadId === params.threadId);
    if (thread === undefined) throw new DataError("thread_not_found");

    const earlier = thread.messages.find((m) => m.id === messageId);
    if (earlier !== undefined) {
      return {
        message: {
          id: messageId,
          threadId: thread.threadId,
          date: earlier.date,
          replayed: true,
        },
      };
    }

    const mailbox = state.mailboxes.find(
      (m) => m.address === thread.mailboxAddress,
    );
    if (mailbox?.status !== "active") {
      throw new DataError("mailbox_not_active");
    }
    const options = demoReplyOptions(state, thread);
    if (options === null) throw new DataError("thread_not_found");
    const choice = parsed.data.recipients ?? { mode: "reply" as const };
    const recipients = resolveReplyRecipients(options, choice);
    if (recipients === null) throw new DataError("invalid_reply_recipient");
    if (
      choice.shown !== undefined &&
      !matchesShownRecipients(recipients, choice.shown)
    ) {
      throw new DataError("reply_recipients_changed");
    }
    const html = appendSignatureHtml(parsed.data.body, mailbox.signature);
    const message: ThreadMessageView = {
      id: messageId,
      from: mailbox.address,
      fromEmail: mailbox.address,
      to: recipients.to.map((person) => person.email).join(", "),
      cc: recipients.cc.map((person) => person.email).join(", "),
      subject: `Re: ${thread.subject.replace(/^(re:\s*)+/i, "")}`,
      date: new Date().toISOString(),
      text: replyHtmlToText(html),
      html: formatEmailHtml(html),
      isOwn: true,
    };
    thread.messages.push(message);
    return {
      message: {
        id: messageId,
        threadId: thread.threadId,
        date: message.date,
      },
    };
  });

  return demoJson(response);
}

const SEQUENCE = "/api/sequences/(?<id>[^/]+)";
const THREAD = "/api/inbox/threads/(?<threadId>[^/]+)";

export const outreachRoutes: DemoRoute[] = [
  route("GET", "/api/sequences", () =>
    demoJson({ sequences: demoSequenceRows(getDemoState()) }),
  ),
  route("POST", "/api/sequences", ({ body }) => {
    const input = parse(sequenceCreateSchema, body);
    const sequence = updateDemoState((state) => {
      // The client token doubles as the id, so a retry finds the same draft.
      const id = input.client_token ?? crypto.randomUUID();
      const existing = state.sequences.find((row) => row.id === id);
      if (existing !== undefined) return existing;

      const row: SequenceRow = {
        id,
        name: input.name,
        status: "draft",
        mailbox_id: input.mailbox_id,
        window_days: input.window_days,
        window_start: input.window_start,
        window_end: input.window_end,
        timezone: input.timezone,
        audience_list_ids: input.audience_list_ids ?? [],
        audience_lead_ids: input.audience_lead_ids ?? [],
        launched_at: null,
        paused_at: null,
        created_at: new Date().toISOString(),
      };
      state.sequences.push(row);
      return row;
    });
    return demoJson({ sequence }, 201);
  }),
  route("POST", "/api/sequences/audience", ({ body }) => {
    const { list_ids } = parse(sequenceAudienceSchema, body);
    const state = getDemoState();
    const ids = new Set(list_ids);
    for (const id of ids) {
      if (!state.lists.some((l) => l.id === id && l.type === "leads")) {
        return demoError("invalid_list", 400);
      }
    }
    const audience = state.leads.flatMap((lead) => {
      const selected = lead.list_ids.filter((id) => ids.has(id));
      return selected.length === 0 ? [] : [demoAudienceLead(lead, selected)];
    });
    const now = new Date();
    return demoJson(
      classifyAudience(audience, demoAudienceSignals(state, now), now),
    );
  }),
  route("GET", SEQUENCE, ({ params }) => {
    const detail = demoSequenceDetail(getDemoState(), params.id);
    return detail === null
      ? demoError("sequence_not_found", 404)
      : demoJson(detail);
  }),
  route("PATCH", SEQUENCE, ({ params, body }) => {
    const input = parse(sequenceUpdateSchema, body);
    const sequence = updateDemoState((state) => {
      const row = findSequence(state, params.id);
      if (
        !windowOrderIsValid({
          window_start: input.window_start ?? row.window_start,
          window_end: input.window_end ?? row.window_end,
        })
      ) {
        reject("invalid_request", 400, {
          field_errors: { window_end: "End time must be after start time." },
        });
      }
      // The name is only a label, so it can change after launch.
      if (Object.keys(input).some((key) => key !== "name")) {
        findDraft(state, params.id);
      }
      return Object.assign(
        row,
        Object.fromEntries(
          Object.entries(input).filter(([, value]) => value !== undefined),
        ),
      );
    });
    return demoJson({ sequence });
  }),
  route("DELETE", SEQUENCE, deleteSequence),
  route("PUT", `${SEQUENCE}/steps`, saveSteps),
  route("PUT", `${SEQUENCE}/overrides`, ({ params, body }) => {
    const input = parse(sequenceRecipientOverrideSchema, body);
    const subject = blankOverride(input.subject);
    const html = blankOverride(input.body);
    const override = updateDemoState((state) => {
      assertOverrideTarget(
        state,
        params.id,
        input.step_position,
        input.lead_id,
      );
      removeOverride(state, params.id, input.step_position, input.lead_id);
      if (subject === null && html === null) return null;

      const value = {
        step_position: input.step_position,
        lead_id: input.lead_id,
        subject,
        body: html,
      };
      state.overrides.push({
        ...value,
        sequence_id: params.id,
        updated_at: new Date().toISOString(),
      });
      return value;
    });
    return demoJson({ override });
  }),
  route("DELETE", `${SEQUENCE}/overrides`, ({ params, url }) => {
    const position = url.searchParams.get("step_position")?.trim() ?? "";
    const leadId = url.searchParams.get("lead_id") ?? "";
    if (!/^\d+$/.test(position) || leadId === "") {
      return demoError("invalid_request", 400, {
        field_errors: { step_position: "Send a step and a lead." },
      });
    }
    updateDemoState((state) => {
      assertOverrideTarget(state, params.id, Number(position), leadId);
      removeOverride(state, params.id, Number(position), leadId);
    });
    return new Response(null, { status: 204 });
  }),
  route("POST", `${SEQUENCE}/preview`, preview),
  route("POST", `${SEQUENCE}/launch`, launch),
  route("POST", `${SEQUENCE}/pause`, ({ params }) =>
    setPaused(params.id, true),
  ),
  route("POST", `${SEQUENCE}/resume`, ({ params }) =>
    setPaused(params.id, false),
  ),
  route("GET", `${SEQUENCE}/engagement`, ({ params, url }) => {
    const enrollmentId = url.searchParams.get("enrollment_id");
    if (enrollmentId === null) {
      return demoError("invalid_request", 400, {
        field_errors: { enrollment_id: "Choose a valid contact." },
      });
    }
    const messages = demoEnrollmentPreviews(
      getDemoState(),
      params.id,
      enrollmentId,
    );
    return messages === null
      ? demoError("enrollment_not_found", 404)
      : demoJson({ messages });
  }),
  route("GET", "/api/inbox", ({ url }) =>
    demoJson({
      replies: demoInboxReplies(
        getDemoState(),
        url.searchParams.get("sequence_id") || null,
      ),
    }),
  ),
  route("GET", "/api/inbox/unread", () =>
    demoJson({ count: demoUnreadCount(getDemoState()) }),
  ),
  route("GET", THREAD, ({ params }) => {
    const state = getDemoState();
    const thread = state.threads.find((t) => t.threadId === params.threadId);
    if (thread === undefined) return demoError("thread_not_found", 404);
    const replyOptions = demoReplyOptions(state, thread);
    return demoJson({
      ...thread,
      recipient: replyOptions?.reply.to[0] ?? thread.recipient,
      replyOptions,
    });
  }),
  route("POST", `${THREAD}/read`, ({ params }) => {
    const readAt = new Date().toISOString();
    updateDemoState((state) => {
      state.threadReads[params.threadId] = readAt;
    });
    return demoJson({
      count: demoUnreadCount(getDemoState()),
      read_at: readAt,
    });
  }),
  route("POST", `${THREAD}/reply`, reply),
  route("POST", `${THREAD}/unread`, ({ params }) => {
    updateDemoState((state) => {
      state.threadReads[params.threadId] = new Date(0).toISOString();
    });
    return demoJson({ count: demoUnreadCount(getDemoState()) });
  }),
  route("DELETE", THREAD, ({ params, url }) => {
    updateDemoState((state) => {
      const through =
        url.searchParams.get("through") ?? new Date().toISOString();
      state.threadHidden[params.threadId] = through;
      state.threadReads[params.threadId] = through;
    });
    return demoJson({ count: demoUnreadCount(getDemoState()) });
  }),
];
