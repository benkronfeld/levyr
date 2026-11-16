import "server-only";

import { computeSequenceMetrics } from "@/lib/sequences/metrics";
import type {
  SequenceSettingsInput,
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
  SequenceRow,
  SequenceStepRow,
  SequenceStepSummary,
} from "@/lib/sequences/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { DataError, type DataErrorCode } from "@/lib/supabase/pg-errors";

const SEQUENCE_COLUMNS =
  "id,name,category,status,mailbox_id,window_days,window_start,window_end," +
  "timezone,include_optout,audience_list_ids,audience_lead_ids," +
  "launched_at,paused_at,created_at";

const STEP_COLUMNS =
  "id,sequence_id,position,template_id,subject_override,body_override," +
  "days_after_previous";

const LEAD_COLUMNS = "id,full_name,email,company,job_title";

/** PostgREST rejects very long `in.(...)` lists; keep each request modest. */
const IN_BATCH_SIZE = 100;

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

/**
 * Runs one `.in()` query per batch of ids and pages each batch so the response
 * cap cannot silently drop rows. Duplicated from the templates repository so
 * this module does not grow a shared helper dependency.
 */
async function selectInBatches<T>(
  ids: readonly string[],
  operation: string,
  query: (
    batch: string[],
    from: number,
    to: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];

  for (let index = 0; index < ids.length; index += IN_BATCH_SIZE) {
    const batch = ids.slice(index, index + IN_BATCH_SIZE);

    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await query(batch, from, from + PAGE_SIZE - 1);
      if (error) throw repositoryError(operation, error.message);

      const page = (data as T[] | null) ?? [];
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
  }

  return rows;
}

interface EnrollmentRecord {
  id: string;
  sequence_id: string;
  status: string;
}

interface MessageRecord {
  id: string;
  enrollment_id: string;
  status: "scheduled" | "sent";
  scheduled_at: string;
}

interface EventMessageRecord {
  message_id: string | null;
}

interface EventEnrollmentRecord {
  enrollment_id: string | null;
}

interface MetricsBundle {
  metrics: Map<string, SequenceMetrics>;
  scheduledAts: Map<string, string[]>;
  activeEnrollmentCounts: Map<string, number>;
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

  for (const id of ids) {
    metrics.set(id, emptyMetrics());
    scheduledAts.set(id, []);
    activeEnrollmentCounts.set(id, 0);
  }
  if (ids.length === 0) {
    return { metrics, scheduledAts, activeEnrollmentCounts };
  }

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
    return { metrics, scheduledAts, activeEnrollmentCounts };
  }

  const messages = await selectInBatches<MessageRecord>(
    unique(enrollmentIds),
    "loadSequenceMetrics",
    (batch, from, to) =>
      supabaseAdmin()
        .from("messages")
        .select("id,enrollment_id,status,scheduled_at")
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
    };
  });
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
async function readSteps(sequenceId: string): Promise<SequenceStepRow[]> {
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

/** Inserts a draft with every settings default applied. */
export async function createSequence(
  input: SequenceSettingsInput,
): Promise<SequenceRow> {
  const { data, error } = await supabaseAdmin()
    .from("sequences")
    .insert({
      name: input.name,
      category: input.category,
      mailbox_id: input.mailbox_id ?? null,
      window_days: input.window_days,
      window_start: input.window_start,
      window_end: input.window_end,
      timezone: input.timezone,
      include_optout: input.include_optout,
      audience_list_ids: input.audience_list_ids ?? [],
      audience_lead_ids: input.audience_lead_ids ?? [],
    })
    .select(SEQUENCE_COLUMNS)
    .single();

  if (error) throw repositoryError("createSequence", error.message);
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
  if (input.category !== undefined) patch.category = input.category;
  if (input.mailbox_id !== undefined) patch.mailbox_id = input.mailbox_id;
  if (input.window_days !== undefined) patch.window_days = input.window_days;
  if (input.window_start !== undefined) patch.window_start = input.window_start;
  if (input.window_end !== undefined) patch.window_end = input.window_end;
  if (input.timezone !== undefined) patch.timezone = input.timezone;
  if (input.include_optout !== undefined) {
    patch.include_optout = input.include_optout;
  }
  if (input.audience_list_ids !== undefined) {
    patch.audience_list_ids = input.audience_list_ids;
  }
  if (input.audience_lead_ids !== undefined) {
    patch.audience_lead_ids = input.audience_lead_ids;
  }

  if (Object.keys(patch).length === 0) return getSequence(id);

  const { data, error } = await supabaseAdmin()
    .from("sequences")
    .update(patch)
    .eq("id", id)
    .eq("status", "draft")
    .select(SEQUENCE_COLUMNS)
    .maybeSingle();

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
  "sequence_no_mailbox",
  "mailbox_not_active",
  "sequence_no_steps",
  "invalid_steps",
  "invalid_audience",
  "template_not_found",
];

/** Maps a raised `RAISE EXCEPTION '<code>'` to its product error. */
function throwRpcError(operation: string, message: string): never {
  for (const code of RPC_ERROR_CODES) {
    if (message.includes(code)) throw new DataError(code);
  }
  throw repositoryError(operation, message);
}

/**
 * Replaces every step through `replace_sequence_steps()`, which locks the
 * sequence, requires draft status, validates the payload, and swaps the rows
 * in one transaction. Re-reads the saved steps ordered by position.
 */
export async function replaceSequenceSteps(
  id: string,
  steps: readonly SequenceStepInput[],
): Promise<SequenceStepRow[]> {
  const { error } = await supabaseAdmin().rpc("replace_sequence_steps", {
    p_sequence_id: id,
    p_steps: steps,
  });

  if (error) throwRpcError("replaceSequenceSteps", error.message);

  return readSteps(id);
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
 * Deletes a draft only. False when the id does not exist; an existing
 * non-draft sequence throws `sequence_not_draft`.
 */
export async function deleteDraftSequence(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("sequences")
    .delete()
    .eq("id", id)
    .eq("status", "draft")
    .select("id")
    .maybeSingle();

  if (error) throw repositoryError("deleteDraftSequence", error.message);
  if (data !== null) return true;

  const existing = await getSequence(id);
  if (existing === null) return false;
  throw new DataError("sequence_not_draft");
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
    email: string;
    company: string | null;
    job_title: string | null;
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
    email: string;
    company: string | null;
    job_title: string | null;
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
 * Loads the signals `classifyAudience` needs: suppressed email/domain sets,
 * lead ids with an active enrollment, and each lead's latest sent timestamp
 * inside the warning window. All reads batch and page.
 */
export async function loadAudienceSignals(
  leadIds: readonly string[],
  now: Date,
  warningDays = 30,
): Promise<AudienceSignals> {
  const ids = unique(leadIds);
  const suppressedEmails = new Set<string>();
  const suppressedDomains = new Set<string>();
  const activeEnrollmentLeadIds = new Set<string>();
  const lastSentAtByLeadId = new Map<string, string>();

  if (ids.length === 0) {
    return {
      suppressedEmails,
      suppressedDomains,
      activeEnrollmentLeadIds,
      lastSentAtByLeadId,
      warningDays,
    };
  }

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("suppression")
      .select("email,domain")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw repositoryError("loadAudienceSignals", error.message);

    const page = (data ?? []) as unknown as {
      email: string | null;
      domain: string | null;
    }[];

    for (const row of page) {
      if (row.email !== null) {
        suppressedEmails.add(row.email.trim().toLowerCase());
      }
      if (row.domain !== null) {
        suppressedDomains.add(row.domain.trim().toLowerCase());
      }
    }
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
    suppressedEmails,
    suppressedDomains,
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
