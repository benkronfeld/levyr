import "server-only";

import type { InboxSequenceOption } from "@/lib/inbox/types";
import { computeSequenceMetrics } from "@/lib/sequences/metrics";
import {
  overrideKey,
  type StepOverrideValue,
} from "@/lib/sequences/overrides";
import type {
  SequenceCreateInput,
  SequenceStepInput,
  SequenceUpdateInput,
} from "@/lib/sequences/schema";
import { deriveCurrentState } from "@/lib/sequences/state";
import type {
  AudienceLead,
  AudienceSignals,
  LaunchResult,
  SequenceDetail,
  SequenceListRow,
  SequenceMetrics,
  SequenceProgression,
  SequenceRow,
  SequenceStepOverrideRow,
  SequenceStepRow,
  SequenceStepSummary,
} from "@/lib/sequences/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { selectInBatches } from "@/lib/supabase/batch";
import {
  DataError,
  isUniqueViolation,
  type DataErrorCode,
} from "@/lib/supabase/pg-errors";

const SEQUENCE_COLUMNS =
  "id,name,status,mailbox_id,window_days,window_start,window_end," +
  "timezone,audience_list_ids,audience_lead_ids," +
  "launched_at,paused_at,created_at";

const STEP_COLUMNS =
  "id,sequence_id,position,template_id,subject_override,body_override," +
  "days_after_previous";

const LEAD_COLUMNS =
  "id,full_name,email,company,job_title,phone,location,linkedin_url";

/** Supabase caps every response at Max Rows (1,000 by default) with no error. */
const PAGE_SIZE = 1_000;

const DAY_MS = 86_400_000;

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

function unique(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

function emptyMetrics(): SequenceMetrics {
  return {
    scheduled: 0,
    sent: 0,
    opened: 0,
    open_rate: null,
    sent_enrollments: 0,
    replied_enrollments: 0,
    reply_rate: null,
  };
}

/** The zero shape used before a sequence's steps and messages are counted. */
function emptyProgression(): SequenceProgression {
  return { steps: [], sent_messages: 0, total_messages: 0, complete: false };
}

interface EnrollmentRecord {
  id: string;
  sequence_id: string;
  status: string;
}

interface MessageRecord {
  id: string;
  enrollment_id: string;
  step_id: string;
  status: "scheduled" | "sent";
  scheduled_at: string;
}

interface EventMessageRecord {
  message_id: string | null;
}

interface EventEnrollmentRecord {
  enrollment_id: string | null;
}

interface StepRecord {
  id: string;
  sequence_id: string;
  position: number;
}

interface MetricsBundle {
  metrics: Map<string, SequenceMetrics>;
  scheduledAts: Map<string, string[]>;
  activeEnrollmentCounts: Map<string, number>;
  progression: Map<string, SequenceProgression>;
}

/**
 * Loads enrollments -> messages (scheduled/sent) -> open events for sent
 * messages -> reply events for enrollments, then aggregates in memory. Every
 * hop batches at 100 ids and pages at 1,000 rows.
 */
async function loadMetricsBundle(
  sequenceIds: readonly string[],
): Promise<MetricsBundle> {
  const ids = unique(sequenceIds);
  const metrics = new Map<string, SequenceMetrics>();
  const scheduledAts = new Map<string, string[]>();
  const activeEnrollmentCounts = new Map<string, number>();
  const progression = new Map<string, SequenceProgression>();

  for (const id of ids) {
    metrics.set(id, emptyMetrics());
    scheduledAts.set(id, []);
    activeEnrollmentCounts.set(id, 0);
    progression.set(id, emptyProgression());
  }
  if (ids.length === 0) {
    return { metrics, scheduledAts, activeEnrollmentCounts, progression };
  }

  // Steps load before enrollments so a draft with steps still reports its
  // segment count even when it has never been launched.
  const steps = await selectInBatches<StepRecord>(
    ids,
    "loadSequenceMetrics",
    (batch, from, to) =>
      supabaseAdmin()
        .from("sequence_steps")
        .select("id,sequence_id,position")
        .in("sequence_id", batch)
        .order("id", { ascending: true })
        .range(from, to),
  );

  const stepPositions = new Map<
    string,
    { sequenceId: string; position: number }
  >();
  const positionsBySequence = new Map<string, Set<number>>();
  /** Per sequence, per step position: how many messages exist and are sent. */
  const countsBySequence = new Map<
    string,
    Map<number, { sent: number; total: number }>
  >();

  for (const step of steps) {
    stepPositions.set(step.id, {
      sequenceId: step.sequence_id,
      position: step.position,
    });

    let positions = positionsBySequence.get(step.sequence_id);
    if (positions === undefined) {
      positions = new Set<number>();
      positionsBySequence.set(step.sequence_id, positions);
    }
    positions.add(step.position);

    let counts = countsBySequence.get(step.sequence_id);
    if (counts === undefined) {
      counts = new Map();
      countsBySequence.set(step.sequence_id, counts);
    }
    if (!counts.has(step.position)) {
      counts.set(step.position, { sent: 0, total: 0 });
    }
  }

  /**
   * Builds every sequence's progression from the step positions and message
   * counts. A sequence is complete when every created message (sent or
   * scheduled) has been sent.
   */
  function buildProgressions(): void {
    for (const id of ids) {
      const positions = positionsBySequence.get(id) ?? new Set<number>();
      const counts = countsBySequence.get(id);

      const stepList = [...positions]
        .sort((a, b) => a - b)
        .map((position) => {
          const count = counts?.get(position);
          return {
            position,
            sent: count?.sent ?? 0,
            total: count?.total ?? 0,
          };
        });

      const sent = stepList.reduce((sum, step) => sum + step.sent, 0);
      const total = stepList.reduce((sum, step) => sum + step.total, 0);

      progression.set(id, {
        steps: stepList,
        sent_messages: sent,
        total_messages: total,
        complete: total > 0 && sent === total,
      });
    }
  }

  buildProgressions();

  const enrollments = await selectInBatches<EnrollmentRecord>(
    ids,
    "loadSequenceMetrics",
    (batch, from, to) =>
      supabaseAdmin()
        .from("enrollments")
        .select("id,sequence_id,status")
        .in("sequence_id", batch)
        .order("id", { ascending: true })
        .range(from, to),
  );

  const enrollmentSequence = new Map<string, string>();
  const enrollmentIds: string[] = [];
  for (const enrollment of enrollments) {
    enrollmentSequence.set(enrollment.id, enrollment.sequence_id);
    enrollmentIds.push(enrollment.id);
    if (enrollment.status === "active") {
      activeEnrollmentCounts.set(
        enrollment.sequence_id,
        (activeEnrollmentCounts.get(enrollment.sequence_id) ?? 0) + 1,
      );
    }
  }
  if (enrollmentIds.length === 0) {
    return { metrics, scheduledAts, activeEnrollmentCounts, progression };
  }

  const messages = await selectInBatches<MessageRecord>(
    unique(enrollmentIds),
    "loadSequenceMetrics",
    (batch, from, to) =>
      supabaseAdmin()
        .from("messages")
        .select("id,enrollment_id,step_id,status,scheduled_at")
        .in("enrollment_id", batch)
        .in("status", ["scheduled", "sent"])
        .order("id", { ascending: true })
        .range(from, to),
  );

  const sentMessages: {
    id: string;
    enrollment_id: string;
    sequence_id: string;
  }[] = [];
  const scheduledCountBySequence = new Map<string, number>();

  for (const message of messages) {
    const sequenceId = enrollmentSequence.get(message.enrollment_id);
    if (sequenceId === undefined) continue;

    const step = stepPositions.get(message.step_id);
    if (step !== undefined && step.sequenceId === sequenceId) {
      const counts = countsBySequence.get(sequenceId);
      const count = counts?.get(step.position);
      if (count !== undefined) {
        count.total += 1;
        if (message.status === "sent") count.sent += 1;
      }
    }

    if (message.status === "sent") {
      sentMessages.push({
        id: message.id,
        enrollment_id: message.enrollment_id,
        sequence_id: sequenceId,
      });
    } else {
      scheduledCountBySequence.set(
        sequenceId,
        (scheduledCountBySequence.get(sequenceId) ?? 0) + 1,
      );
      scheduledAts.get(sequenceId)?.push(message.scheduled_at);
    }
  }

  const openMessageIds = new Set<string>();
  if (sentMessages.length > 0) {
    const events = await selectInBatches<EventMessageRecord>(
      unique(sentMessages.map((message) => message.id)),
      "loadSequenceMetrics",
      (batch, from, to) =>
        supabaseAdmin()
          .from("events")
          .select("message_id")
          .in("message_id", batch)
          .eq("type", "open")
          .order("id", { ascending: true })
          .range(from, to),
    );

    for (const event of events) {
      if (event.message_id !== null) openMessageIds.add(event.message_id);
    }
  }

  const replyEnrollmentIds = new Set<string>();
  const replies = await selectInBatches<EventEnrollmentRecord>(
    unique(enrollmentIds),
    "loadSequenceMetrics",
    (batch, from, to) =>
      supabaseAdmin()
        .from("events")
        .select("enrollment_id")
        .in("enrollment_id", batch)
        .eq("type", "reply")
        .order("id", { ascending: true })
        .range(from, to),
  );

  for (const reply of replies) {
    if (reply.enrollment_id !== null) {
      replyEnrollmentIds.add(reply.enrollment_id);
    }
  }

  buildProgressions();

  const computed = computeSequenceMetrics({
    sequenceIds: ids,
    sentMessages,
    openMessageIds,
    replyEnrollmentIds,
    scheduledCountBySequence,
  });

  return {
    metrics: computed,
    scheduledAts,
    activeEnrollmentCounts,
    progression,
  };
}

/** Every sequence, newest first, with metrics and derived current state. */
export async function listSequencesWithMetrics(): Promise<SequenceListRow[]> {
  const rows: SequenceRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("sequences")
      .select(SEQUENCE_COLUMNS)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      throw repositoryError("listSequencesWithMetrics", error.message);
    }

    const page = (data ?? []) as unknown as SequenceRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  const bundle = await loadMetricsBundle(rows.map((row) => row.id));
  const now = new Date();

  return rows.map((row) => {
    const metrics = bundle.metrics.get(row.id) ?? emptyMetrics();
    const progress = bundle.progression.get(row.id) ?? emptyProgression();

    return {
      ...row,
      metrics,
      current_state: deriveCurrentState({
        status: row.status,
        paused_at: row.paused_at,
        scheduled_ats: bundle.scheduledAts.get(row.id) ?? [],
        sent_count: metrics.sent,
        active_enrollment_count:
          bundle.activeEnrollmentCounts.get(row.id) ?? 0,
        now,
      }),
      progression: progress,
    };
  });
}

/**
 * Id and name only, ordered by name, for the Inbox and Engagement filters.
 * Every sequence is offered, whatever its status, so a finished sequence's
 * replies and opens remain reachable.
 */
export async function listSequenceOptions(): Promise<InboxSequenceOption[]> {
  const options: InboxSequenceOption[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("sequences")
      .select("id,name")
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw repositoryError("listSequenceOptions", error.message);

    const page = (data ?? []) as unknown as InboxSequenceOption[];
    options.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  return options;
}

/** A single sequence, or null when the id does not exist. */
export async function getSequence(id: string): Promise<SequenceRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("sequences")
    .select(SEQUENCE_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw repositoryError("getSequence", error.message);
  return (data as unknown as SequenceRow | null) ?? null;
}

/** Steps ordered by position, without template names. */
export async function readSteps(
  sequenceId: string,
): Promise<SequenceStepRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("sequence_steps")
    .select(STEP_COLUMNS)
    .eq("sequence_id", sequenceId)
    .order("position", { ascending: true });

  if (error) throw repositoryError("readSteps", error.message);
  return (data ?? []) as unknown as SequenceStepRow[];
}

interface StepWithTemplate extends SequenceStepRow {
  templates: { name: string } | null;
}

/** Steps ordered by position with each template's display name attached. */
async function readStepSummaries(
  sequenceId: string,
): Promise<SequenceStepSummary[]> {
  const { data, error } = await supabaseAdmin()
    .from("sequence_steps")
    .select(`${STEP_COLUMNS},templates(name)`)
    .eq("sequence_id", sequenceId)
    .order("position", { ascending: true });

  if (error) throw repositoryError("readStepSummaries", error.message);

  return ((data ?? []) as unknown as StepWithTemplate[]).map(
    ({ templates, ...step }) => ({
      ...step,
      template_name: templates?.name ?? null,
    }),
  );
}

/** The detail page payload, or null when the sequence is missing. */
export async function getSequenceDetail(
  id: string,
): Promise<SequenceDetail | null> {
  const sequence = await getSequence(id);
  if (sequence === null) return null;

  const [steps, bundle, counts] = await Promise.all([
    readStepSummaries(id),
    loadMetricsBundle([id]),
    getSequenceEnrollmentCounts(id),
  ]);

  const metrics = bundle.metrics.get(id) ?? emptyMetrics();

  return {
    sequence,
    steps,
    metrics,
    current_state: deriveCurrentState({
      status: sequence.status,
      paused_at: sequence.paused_at,
      scheduled_ats: bundle.scheduledAts.get(id) ?? [],
      sent_count: metrics.sent,
      active_enrollment_count: counts.active,
      now: new Date(),
    }),
    active_enrollments: counts.active,
    total_enrollments: counts.total,
  };
}

/** The small sequence slice preflight needs before a send, or null. */
export async function getSequenceRuntimeState(id: string): Promise<{
  id: string;
  status: SequenceRow["status"];
  paused_at: string | null;
  mailbox_id: string | null;
} | null> {
  const { data, error } = await supabaseAdmin()
    .from("sequences")
    .select("id,status,paused_at,mailbox_id")
    .eq("id", id)
    .maybeSingle();

  if (error) throw repositoryError("getSequenceRuntimeState", error.message);
  return (data as unknown as {
    id: string;
    status: SequenceRow["status"];
    paused_at: string | null;
    mailbox_id: string | null;
  } | null) ?? null;
}

/** Finds the draft a retried create already made, by its idempotency token. */
async function getSequenceByClientToken(
  token: string,
): Promise<SequenceRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("sequences")
    .select(SEQUENCE_COLUMNS)
    .eq("client_token", token)
    .maybeSingle();

  if (error) throw repositoryError("getSequenceByClientToken", error.message);
  return (data as unknown as SequenceRow | null) ?? null;
}

/** The name and audience may have been edited between the create and retry. */
async function applyRetriedCreate(
  existing: SequenceRow,
  input: SequenceCreateInput,
): Promise<SequenceRow> {
  if (existing.status !== "draft") return existing;
  const updated = await updateSequenceDraft(existing.id, {
    name: input.name,
    audience_list_ids: input.audience_list_ids,
    audience_lead_ids: input.audience_lead_ids,
  });
  return updated ?? existing;
}

/**
 * Creates a draft. When the request carries a `client_token`, a repeat after a
 * lost response returns the row the first attempt committed instead of leaving
 * a second empty draft, with the retry's name and audience applied to it.
 */
export async function createSequence(
  input: SequenceCreateInput,
): Promise<SequenceRow> {
  const { data, error } = await supabaseAdmin()
    .from("sequences")
    .insert({
      name: input.name,
      mailbox_id: input.mailbox_id ?? null,
      window_days: input.window_days,
      window_start: input.window_start,
      window_end: input.window_end,
      timezone: input.timezone,
      audience_list_ids: input.audience_list_ids ?? [],
      audience_lead_ids: input.audience_lead_ids ?? [],
      client_token: input.client_token ?? null,
    })
    .select(SEQUENCE_COLUMNS)
    .single();

  if (error) {
    if (input.client_token !== undefined && isUniqueViolation(error)) {
      const existing = await getSequenceByClientToken(input.client_token);
      if (existing !== null) return applyRetriedCreate(existing, input);
    }
    throw repositoryError("createSequence", error.message);
  }

  return data as unknown as SequenceRow;
}

/**
 * Patches a draft only. Returns null when the id does not exist; throws
 * `sequence_not_draft` when the row exists outside draft status.
 */
export async function updateSequenceDraft(
  id: string,
  input: SequenceUpdateInput,
): Promise<SequenceRow | null> {
  const patch: Record<string, unknown> = {};

  if (input.name !== undefined) patch.name = input.name;
  if (input.mailbox_id !== undefined) patch.mailbox_id = input.mailbox_id;
  if (input.window_days !== undefined) patch.window_days = input.window_days;
  if (input.window_start !== undefined) patch.window_start = input.window_start;
  if (input.window_end !== undefined) patch.window_end = input.window_end;
  if (input.timezone !== undefined) patch.timezone = input.timezone;
  if (input.audience_list_ids !== undefined) {
    patch.audience_list_ids = input.audience_list_ids;
  }
  if (input.audience_lead_ids !== undefined) {
    patch.audience_lead_ids = input.audience_lead_ids;
  }

  if (Object.keys(patch).length === 0) return getSequence(id);

  // The name is only a label, so it can change after launch. Nothing else can.
  const renameOnly = Object.keys(patch).every((key) => key === "name");
  let query = supabaseAdmin().from("sequences").update(patch).eq("id", id);
  if (!renameOnly) query = query.eq("status", "draft");
  const { data, error } = await query.select(SEQUENCE_COLUMNS).maybeSingle();

  if (error) throw repositoryError("updateSequenceDraft", error.message);
  if (data !== null) return data as unknown as SequenceRow;

  const existing = await getSequence(id);
  if (existing === null) return null;
  if (existing.status !== "draft") throw new DataError("sequence_not_draft");
  return null;
}

const RPC_ERROR_CODES: readonly DataErrorCode[] = [
  "sequence_not_found",
  "sequence_not_draft",
  "sequence_send_in_flight",
  "sequence_no_mailbox",
  "mailbox_not_active",
  "sequence_no_steps",
  "invalid_steps",
  "invalid_audience",
  "no_eligible_leads",
  "template_not_found",
];

/** Maps a raised `RAISE EXCEPTION '<code>'` to its product error. */
function throwRpcError(operation: string, message: string): never {
  for (const code of RPC_ERROR_CODES) {
    if (message.includes(code)) throw new DataError(code);
  }
  throw repositoryError(operation, message);
}

/** A template's subject, distinguishing a missing template from no subject. */
async function readTemplateSubject(
  templateId: string,
): Promise<{ found: boolean; subject: string | null }> {
  const { data, error } = await supabaseAdmin()
    .from("templates")
    .select("subject")
    .eq("id", templateId)
    .maybeSingle();

  if (error) throw repositoryError("readTemplateSubject", error.message);
  if (data === null) return { found: false, subject: null };

  return {
    found: true,
    subject: (data as unknown as { subject: string | null }).subject,
  };
}

/**
 * The opener must supply a subject itself: a non-blank step override or a
 * template with a non-blank subject. A follow-up may inherit the thread's
 * subject instead. A missing template is left to the RPC's template_not_found.
 */
async function assertOpenerSubject(input: {
  templateId: string | null;
  subjectOverride: string | null;
}): Promise<void> {
  if ((input.subjectOverride ?? "").trim() !== "") return;
  if (input.templateId === null) return;

  const template = await readTemplateSubject(input.templateId);
  if (template.found && (template.subject ?? "").trim() === "") {
    throw new DataError("invalid_steps");
  }
}

/**
 * Replaces every step through `replace_sequence_steps()`, which locks the
 * sequence, requires draft status, validates the payload, swaps the rows, and
 * remaps per-recipient overrides for any removed positions — all in one
 * transaction, so a failed remap can never leave the steps and overrides out
 * of step. `p_step_save_id` is the idempotency key for the batch, and
 * `p_step_count_before` the staleness guard. Returns the saved step count — the
 * RPC commits atomically, so there is no post-commit read that could fail.
 */
export async function replaceSequenceSteps(
  id: string,
  steps: readonly SequenceStepInput[],
  removedPositions: readonly number[] = [],
  stepCountBefore?: number,
  stepSaveId?: string,
): Promise<number> {
  const opener = steps[0];
  if (opener !== undefined) {
    await assertOpenerSubject({
      templateId: opener.template_id ?? null,
      subjectOverride: opener.subject_override ?? null,
    });
  }

  const { data, error } = await supabaseAdmin().rpc("replace_sequence_steps", {
    p_sequence_id: id,
    p_steps: steps,
    p_removed_positions: [...removedPositions],
    p_step_count_before: stepCountBefore ?? null,
    p_step_save_id: stepSaveId ?? null,
  });

  if (error) throwRpcError("replaceSequenceSteps", error.message);
  return typeof data === "number" ? data : steps.length;
}

const OVERRIDE_COLUMNS =
  "sequence_id,step_position,lead_id,subject,body,updated_at";

/**
 * Every override for the sequence, limited to the given leads, keyed by
 * `overrideKey(step_position, lead_id)`.
 */
export async function loadStepOverrides(
  sequenceId: string,
  leadIds: readonly string[],
): Promise<Map<string, StepOverrideValue>> {
  const overrides = new Map<string, StepOverrideValue>();

  const rows = await selectInBatches<SequenceStepOverrideRow>(
    unique(leadIds),
    "loadStepOverrides",
    (batch, from, to) =>
      supabaseAdmin()
        .from("sequence_step_overrides")
        .select(OVERRIDE_COLUMNS)
        .eq("sequence_id", sequenceId)
        .in("lead_id", batch)
        .order("lead_id", { ascending: true })
        .order("step_position", { ascending: true })
        .range(from, to),
  );

  for (const row of rows) {
    overrides.set(overrideKey(row.step_position, row.lead_id), {
      subject: row.subject,
      body: row.body,
    });
  }

  return overrides;
}

/** Inserts or replaces one recipient's override for one step. */
export async function saveStepOverride(input: {
  sequenceId: string;
  stepPosition: number;
  leadId: string;
  subject: string | null;
  body: string | null;
}): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("sequence_step_overrides")
    .upsert(
      {
        sequence_id: input.sequenceId,
        step_position: input.stepPosition,
        lead_id: input.leadId,
        subject: input.subject,
        body: input.body,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "sequence_id,step_position,lead_id" },
    );

  if (error) throw repositoryError("saveStepOverride", error.message);
}

/** Removes one recipient's override for one step. Missing rows are fine. */
export async function deleteStepOverride(input: {
  sequenceId: string;
  stepPosition: number;
  leadId: string;
}): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("sequence_step_overrides")
    .delete()
    .eq("sequence_id", input.sequenceId)
    .eq("step_position", input.stepPosition)
    .eq("lead_id", input.leadId);

  if (error) throw repositoryError("deleteStepOverride", error.message);
}

/**
 * Launches a draft through `launch_sequence()`, which inserts active
 * enrollments (deduped against active ones), one step-0 message per new
 * enrollment, and activates the sequence atomically. `blocked_lead_ids` are
 * the requested leads that ended up without an active enrollment.
 */
export async function launchSequence(
  id: string,
  leadIds: readonly string[],
  scheduledAt: string | null,
): Promise<LaunchResult> {
  // Re-check the opener at launch: a template's subject could have been
  // cleared after the steps were saved, which would fail every send.
  const steps = await readSteps(id);
  const opener = steps.find((step) => step.position === 0);
  if (opener !== undefined) {
    await assertOpenerSubject({
      templateId: opener.template_id,
      subjectOverride: opener.subject_override,
    });
  }

  const { data, error } = await supabaseAdmin().rpc("launch_sequence", {
    p_sequence_id: id,
    p_lead_ids: leadIds,
    p_scheduled_at: scheduledAt,
  });

  if (error) throwRpcError("launchSequence", error.message);

  const result = (data ?? {}) as Partial<LaunchResult>;
  return {
    enrolled_lead_ids: result.enrolled_lead_ids ?? [],
    blocked_lead_ids: result.blocked_lead_ids ?? [],
    messages_created: result.messages_created ?? 0,
  };
}

/** Pauses an active sequence. Missing returns null; non-active throws. */
export async function pauseSequence(id: string): Promise<SequenceRow | null> {
  const existing = await getSequence(id);
  if (existing === null) return null;
  if (existing.status !== "active") throw new DataError("sequence_not_active");

  // coalesce(paused_at, now()): an already-paused sequence keeps its timestamp.
  if (existing.paused_at !== null) return existing;

  const { data, error } = await supabaseAdmin()
    .from("sequences")
    .update({ paused_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "active")
    .is("paused_at", null)
    .select(SEQUENCE_COLUMNS)
    .maybeSingle();

  if (error) throw repositoryError("pauseSequence", error.message);
  if (data !== null) return data as unknown as SequenceRow;

  // A concurrent status change won the race.
  const reread = await getSequence(id);
  if (reread === null) return null;
  if (reread.status !== "active") throw new DataError("sequence_not_active");
  return reread;
}

/** Resumes a paused (or running) active sequence. Idempotent. */
export async function resumeSequence(id: string): Promise<SequenceRow | null> {
  const existing = await getSequence(id);
  if (existing === null) return null;
  if (existing.status !== "active") throw new DataError("sequence_not_active");

  const { data, error } = await supabaseAdmin()
    .from("sequences")
    .update({ paused_at: null })
    .eq("id", id)
    .eq("status", "active")
    .select(SEQUENCE_COLUMNS)
    .maybeSingle();

  if (error) throw repositoryError("resumeSequence", error.message);
  if (data !== null) return data as unknown as SequenceRow;

  const reread = await getSequence(id);
  if (reread === null) return null;
  if (reread.status !== "active") throw new DataError("sequence_not_active");
  return reread;
}

/**
 * Deletes a sequence in any status. An active sequence is paused and its
 * enrollments, messages, overrides, and steps are removed in the same
 * transaction. False when the id does not exist; a claimed send in flight
 * throws `sequence_send_in_flight`.
 */
export async function deleteSequence(id: string): Promise<boolean> {
  const { error } = await supabaseAdmin().rpc("delete_sequence", {
    p_sequence_id: id,
  });

  if (error) {
    if (error.message.includes("sequence_not_found")) return false;
    throwRpcError("deleteSequence", error.message);
  }
  return true;
}

/**
 * Marks an active sequence completed once it has no active enrollments.
 * Idempotent: an already-completed or missing sequence returns false, and an
 * active enrollment always prevents the transition.
 */
export async function markSequenceCompletedIfDone(
  sequenceId: string,
): Promise<boolean> {
  const { count, error } = await supabaseAdmin()
    .from("enrollments")
    .select("id", { count: "exact", head: true })
    .eq("sequence_id", sequenceId)
    .eq("status", "active");

  if (error) {
    throw repositoryError("markSequenceCompletedIfDone", error.message);
  }
  if ((count ?? 0) > 0) return false;

  const { data, error: updateError } = await supabaseAdmin()
    .from("sequences")
    .update({ status: "completed", paused_at: null })
    .eq("id", sequenceId)
    .eq("status", "active")
    .select("id")
    .maybeSingle();

  if (updateError) {
    throw repositoryError("markSequenceCompletedIfDone", updateError.message);
  }
  return data !== null;
}

/**
 * Loads every lead in the selected lists. The lists must exist and all be
 * `type = 'leads'`; anything else is `invalid_list`. Memberships are deduped
 * by lead id and each lead carries every selected list it belongs to.
 */
export async function loadAudienceForLists(
  listIds: readonly string[],
): Promise<AudienceLead[]> {
  const ids = unique(listIds);
  if (ids.length === 0) return [];

  const lists = await selectInBatches<{ id: string; type: string }>(
    ids,
    "loadAudienceForLists",
    (batch, from, to) =>
      supabaseAdmin()
        .from("lists")
        .select("id,type")
        .in("id", batch)
        .order("id", { ascending: true })
        .range(from, to),
  );

  const found = new Set(lists.map((list) => list.id));
  if (found.size !== ids.length) throw new DataError("invalid_list");
  if (lists.some((list) => list.type !== "leads")) {
    throw new DataError("invalid_list");
  }

  const memberships = await selectInBatches<{
    lead_id: string;
    list_id: string;
  }>(ids, "loadAudienceForLists", (batch, from, to) =>
    supabaseAdmin()
      .from("lead_list_members")
      .select("lead_id,list_id")
      .in("list_id", batch)
      .order("list_id", { ascending: true })
      .order("lead_id", { ascending: true })
      .range(from, to),
  );

  const listIdsByLead = new Map<string, string[]>();
  for (const membership of memberships) {
    const existing = listIdsByLead.get(membership.lead_id);
    if (existing === undefined) {
      listIdsByLead.set(membership.lead_id, [membership.list_id]);
    } else if (!existing.includes(membership.list_id)) {
      existing.push(membership.list_id);
    }
  }

  const leadIds = [...listIdsByLead.keys()];
  if (leadIds.length === 0) return [];

  const leads = await selectInBatches<{
    id: string;
    full_name: string;
    email: string | null;
    company: string | null;
    job_title: string | null;
    phone: string | null;
    location: string | null;
    linkedin_url: string | null;
  }>(leadIds, "loadAudienceForLists", (batch, from, to) =>
    supabaseAdmin()
      .from("leads")
      .select(LEAD_COLUMNS)
      .in("id", batch)
      .order("id", { ascending: true })
      .range(from, to),
  );

  return leads.map((lead) => ({
    ...lead,
    list_ids: listIdsByLead.get(lead.id) ?? [],
  }));
}

/**
 * Loads explicit leads (launch/preview snapshots) with their list memberships.
 * Unknown ids are `invalid_audience` so a stale wizard selection cannot launch
 * against deleted leads.
 */
export async function loadAudienceByLeadIds(
  leadIds: readonly string[],
): Promise<AudienceLead[]> {
  const ids = unique(leadIds);
  if (ids.length === 0) return [];

  const leads = await selectInBatches<{
    id: string;
    full_name: string;
    email: string | null;
    company: string | null;
    job_title: string | null;
    phone: string | null;
    location: string | null;
    linkedin_url: string | null;
  }>(ids, "loadAudienceByLeadIds", (batch, from, to) =>
    supabaseAdmin()
      .from("leads")
      .select(LEAD_COLUMNS)
      .in("id", batch)
      .order("id", { ascending: true })
      .range(from, to),
  );

  if (leads.length !== ids.length) throw new DataError("invalid_audience");

  const listIdsByLead = new Map<string, string[]>();
  const memberships = await selectInBatches<{
    lead_id: string;
    list_id: string;
  }>(ids, "loadAudienceByLeadIds", (batch, from, to) =>
    supabaseAdmin()
      .from("lead_list_members")
      .select("lead_id,list_id")
      .in("lead_id", batch)
      .order("lead_id", { ascending: true })
      .order("list_id", { ascending: true })
      .range(from, to),
  );

  for (const membership of memberships) {
    const existing = listIdsByLead.get(membership.lead_id);
    if (existing === undefined) {
      listIdsByLead.set(membership.lead_id, [membership.list_id]);
    } else if (!existing.includes(membership.list_id)) {
      existing.push(membership.list_id);
    }
  }

  return leads.map((lead) => ({
    ...lead,
    list_ids: listIdsByLead.get(lead.id) ?? [],
  }));
}

/**
 * Loads the signals `classifyAudience` needs: bounced addresses,
 * lead ids with an active enrollment, and each lead's latest sent timestamp
 * inside the warning window. All reads batch and page.
 */
export async function loadAudienceSignals(
  leadIds: readonly string[],
  now: Date,
  warningDays = 30,
): Promise<AudienceSignals> {
  const ids = unique(leadIds);
  const bouncedEmails = new Set<string>();
  const activeEnrollmentLeadIds = new Set<string>();
  const lastSentAtByLeadId = new Map<string, string>();

  if (ids.length === 0) {
    return {
      bouncedEmails,
      activeEnrollmentLeadIds,
      lastSentAtByLeadId,
      warningDays,
    };
  }

  // Bounces are read across every lead, so a re-added contact stays blocked.
  // The poll records a bounce event; the pre-send check only sets the status.
  const addBounced = (address: string | null | undefined) => {
    const email = (address ?? "").trim().toLowerCase();
    if (email !== "") bouncedEmails.add(email);
  };

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("messages")
      .select("id,to_email,enrollments!inner(status)")
      .eq("status", "sent")
      .eq("enrollments.status", "bounced")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw repositoryError("loadAudienceSignals", error.message);

    const page = (data ?? []) as unknown as { to_email: string | null }[];
    for (const row of page) addBounced(row.to_email);
    if (page.length < PAGE_SIZE) break;
  }

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("events")
      .select("id,messages!inner(to_email)")
      .eq("type", "bounce")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw repositoryError("loadAudienceSignals", error.message);

    const page = (data ?? []) as unknown as {
      messages: { to_email: string | null } | null;
    }[];
    for (const row of page) addBounced(row.messages?.to_email);
    if (page.length < PAGE_SIZE) break;
  }

  // Outlives a deleted sequence, which takes the rows above with it.
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("bounced_addresses")
      .select("email")
      .order("email", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw repositoryError("loadAudienceSignals", error.message);

    const page = (data ?? []) as unknown as { email: string }[];
    for (const row of page) addBounced(row.email);
    if (page.length < PAGE_SIZE) break;
  }

  const enrollments = await selectInBatches<{
    id: string;
    lead_id: string;
    status: string;
  }>(ids, "loadAudienceSignals", (batch, from, to) =>
    supabaseAdmin()
      .from("enrollments")
      .select("id,lead_id,status")
      .in("lead_id", batch)
      .order("id", { ascending: true })
      .range(from, to),
  );

  const leadIdByEnrollment = new Map<string, string>();
  for (const enrollment of enrollments) {
    leadIdByEnrollment.set(enrollment.id, enrollment.lead_id);
    if (enrollment.status === "active") {
      activeEnrollmentLeadIds.add(enrollment.lead_id);
    }
  }

  if (leadIdByEnrollment.size > 0) {
    const cutoff = new Date(now.getTime() - warningDays * DAY_MS).toISOString();
    const messages = await selectInBatches<{
      id: string;
      enrollment_id: string;
      sent_at: string;
    }>(unique([...leadIdByEnrollment.keys()]), "loadAudienceSignals", (batch, from, to) =>
      supabaseAdmin()
        .from("messages")
        .select("id,enrollment_id,sent_at")
        .in("enrollment_id", batch)
        .eq("status", "sent")
        .gte("sent_at", cutoff)
        .order("id", { ascending: true })
        .range(from, to),
    );

    for (const message of messages) {
      const leadId = leadIdByEnrollment.get(message.enrollment_id);
      if (leadId === undefined) continue;

      const previous = lastSentAtByLeadId.get(leadId);
      const previousMs = previous === undefined ? null : Date.parse(previous);
      const currentMs = Date.parse(message.sent_at);
      if (
        previous === undefined ||
        previousMs === null ||
        Number.isNaN(previousMs) ||
        (!Number.isNaN(currentMs) && currentMs >= previousMs)
      ) {
        lastSentAtByLeadId.set(leadId, message.sent_at);
      }
    }
  }

  return {
    bouncedEmails,
    activeEnrollmentLeadIds,
    lastSentAtByLeadId,
    warningDays,
  };
}

/** Active and total enrollment counts for one sequence. */
export async function getSequenceEnrollmentCounts(
  id: string,
): Promise<{ active: number; total: number }> {
  const [totalResult, activeResult] = await Promise.all([
    supabaseAdmin()
      .from("enrollments")
      .select("id", { count: "exact", head: true })
      .eq("sequence_id", id),
    supabaseAdmin()
      .from("enrollments")
      .select("id", { count: "exact", head: true })
      .eq("sequence_id", id)
      .eq("status", "active"),
  ]);

  if (totalResult.error) {
    throw repositoryError(
      "getSequenceEnrollmentCounts",
      totalResult.error.message,
    );
  }
  if (activeResult.error) {
    throw repositoryError(
      "getSequenceEnrollmentCounts",
      activeResult.error.message,
    );
  }

  return {
    active: activeResult.count ?? 0,
    total: totalResult.count ?? 0,
  };
}
