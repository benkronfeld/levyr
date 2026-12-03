import "server-only";

import {
  buildEngagementMessages,
  type EngagementMessageInput,
  type EngagementTemplateInput,
} from "@/lib/engagement/messages";
import type {
  EngagementEventInput,
  EngagementMessage,
  SequenceContactInput,
} from "@/lib/engagement/types";
import type { StepOverrideValue } from "@/lib/sequences/overrides";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadStepOverrides, readSteps } from "@/lib/supabase/sequences";

/** Supabase caps every response at Max Rows (1,000 by default) with no error. */
const PAGE_SIZE = 1_000;

/**
 * PostgREST returns a to-one embed as an object, but older/ambiguous
 * relationship hints can arrive as an array. Read either defensively.
 */
interface RawSequenceRef {
  id: string;
  name: string;
}

interface RawLeadRef {
  full_name: string | null;
  email: string | null;
}

interface RawEnrollmentRef {
  sequence_id: string;
  sequences: RawSequenceRef | RawSequenceRef[] | null;
  leads: RawLeadRef | RawLeadRef[] | null;
}

interface RawMessageRef {
  to_email: string | null;
}

interface RawEngagementRow {
  type: string;
  occurred_at: string;
  probable_proxy: boolean | null;
  enrollment_id: string | null;
  /** Left embed: open events have no `message_id`. */
  messages: RawMessageRef | RawMessageRef[] | null;
  enrollments: RawEnrollmentRef | RawEnrollmentRef[] | null;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

/** First element when PostgREST returned an array, else the value itself. */
function firstEmbed<T>(value: T | T[] | null | undefined): T | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

/**
 * Every open and reply event, newest first, reduced to what the Engagement
 * aggregator needs. `sequenceId` narrows to one sequence; null means all.
 *
 * Opens never carry `message_id`, so `messages` is a LEFT embed and contributes
 * the recipient email only as a fallback when the lead row is gone.
 */
export async function listEngagementEvents(
  sequenceId: string | null,
): Promise<EngagementEventInput[]> {
  const rows: RawEngagementRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabaseAdmin()
      .from("events")
      .select(
        "type,occurred_at,probable_proxy,enrollment_id,messages(to_email)," +
          "enrollments!inner(sequence_id,sequences!inner(id,name)," +
          "leads(full_name,email))",
      )
      .in("type", ["open", "reply"]);

    if (sequenceId !== null) {
      query = query.eq("enrollments.sequence_id", sequenceId);
    }

    const { data, error } = await query
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      throw repositoryError("listEngagementEvents", error.message);
    }

    const page = (data ?? []) as unknown as RawEngagementRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  const events: EngagementEventInput[] = [];

  for (const row of rows) {
    const enrollment = firstEmbed(row.enrollments);
    if (enrollment === null) continue;

    const sequence = firstEmbed(enrollment.sequences);
    if (sequence === null) continue;

    if (row.type !== "open" && row.type !== "reply") continue;
    if (row.enrollment_id === null) continue;
    if (typeof row.occurred_at !== "string") continue;

    const lead = firstEmbed(enrollment.leads);
    const message = firstEmbed(row.messages);

    const email = (lead?.email ?? message?.to_email ?? "").trim();
    if (email === "") continue;

    events.push({
      enrollmentId: row.enrollment_id,
      type: row.type,
      occurredAt: row.occurred_at,
      probableProxy: row.probable_proxy === true,
      sequenceId: enrollment.sequence_id,
      sequenceName: sequence.name,
      name: lead?.full_name ?? null,
      email,
    });
  }

  return events;
}

interface RawContactMessageRef {
  to_email: string | null;
}

interface RawContactRow {
  id: string;
  status: string;
  leads: RawLeadRef | RawLeadRef[] | null;
  /** One-to-many LEFT embed: an enrollment may have no message yet. */
  messages: RawContactMessageRef | RawContactMessageRef[] | null;
}

/**
 * Every enrollment in one sequence, reduced to the fields the Engagement tab
 * needs. Ordered oldest first so the row order is stable across pages.
 *
 * `messages` is a LEFT embed (an enrollment may have no message yet) and its
 * `to_email` is only the fallback when the lead row is gone.
 */
export async function listSequenceContacts(
  sequenceId: string,
): Promise<SequenceContactInput[]> {
  const rows: RawContactRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("enrollments")
      .select("id,status,leads(full_name,email),messages(to_email)")
      .eq("sequence_id", sequenceId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      throw repositoryError("listSequenceContacts", error.message);
    }

    const page = (data ?? []) as unknown as RawContactRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  const contacts: SequenceContactInput[] = [];

  for (const row of rows) {
    if (typeof row.id !== "string") continue;

    const lead = firstEmbed(row.leads);

    let recipientEmail: string | null = null;
    const messages = Array.isArray(row.messages)
      ? row.messages
      : row.messages === null || row.messages === undefined
        ? []
        : [row.messages];

    for (const message of messages) {
      if (message === null || typeof message !== "object") continue;
      if (typeof message.to_email !== "string") continue;
      const candidate = message.to_email.trim();
      if (candidate === "") continue;
      recipientEmail = candidate;
      break;
    }

    const email = (lead?.email ?? recipientEmail ?? "").trim();
    if (email === "") continue;

    contacts.push({
      enrollmentId: row.id,
      name: typeof lead?.full_name === "string" ? lead.full_name : null,
      email,
    });
  }

  return contacts;
}

interface RawEnrollmentLeadRef {
  full_name: string | null;
  company: string | null;
  job_title: string | null;
}

interface RawEnrollmentRow {
  status: string;
  lead_id: string | null;
  leads: RawEnrollmentLeadRef | RawEnrollmentLeadRef[] | null;
}

const MESSAGE_PREVIEW_COLUMNS =
  "id,step_id,status,scheduled_at,sent_at," +
  "rendered_subject,rendered_body,rendered_body_text";

/**
 * One enrollment's outbound messages (opener and any follow-ups) with their
 * subject and body, for the Engagement tab's expandable row.
 *
 * Sent messages use the snapshot stored when they were sent; scheduled,
 * sending, and failed ones are rendered from the step, template, and overrides
 * by `buildEngagementMessages`. Replies are not included — those live in the
 * Inbox. Returns null when the enrollment is not in this sequence.
 */
export async function listEnrollmentMessagePreviews(
  sequenceId: string,
  enrollmentId: string,
): Promise<EngagementMessage[] | null> {
  const { data: enrollment, error: enrollmentError } = await supabaseAdmin()
    .from("enrollments")
    .select("status,lead_id,leads(full_name,company,job_title)")
    .eq("id", enrollmentId)
    .eq("sequence_id", sequenceId)
    .maybeSingle();

  if (enrollmentError) {
    throw repositoryError(
      "listEnrollmentMessagePreviews",
      enrollmentError.message,
    );
  }
  if (enrollment === null) return null;

  const row = enrollment as unknown as RawEnrollmentRow;
  const lead = firstEmbed(row.leads);
  const leadId = row.lead_id;

  const steps = await readSteps(sequenceId);
  const templateIds = [
    ...new Set(
      steps
        .map((step) => step.template_id)
        .filter((id): id is string => id !== null),
    ),
  ];

  const [messageResult, templateResult, overrides] = await Promise.all([
    supabaseAdmin()
      .from("messages")
      .select(MESSAGE_PREVIEW_COLUMNS)
      .eq("enrollment_id", enrollmentId),
    templateIds.length === 0
      ? Promise.resolve({ data: [] as EngagementTemplateInput[], error: null })
      : supabaseAdmin()
          .from("templates")
          .select("id,subject,body")
          .in("id", templateIds),
    leadId === null
      ? Promise.resolve(new Map<string, StepOverrideValue>())
      : loadStepOverrides(sequenceId, [leadId]),
  ]);

  if (messageResult.error) {
    throw repositoryError(
      "listEnrollmentMessagePreviews",
      messageResult.error.message,
    );
  }
  if (templateResult.error) {
    throw repositoryError(
      "listEnrollmentMessagePreviews",
      templateResult.error.message,
    );
  }

  // Scheduled and upcoming rows are rendered the way the send will render
  // them, including the sequence mailbox's signature.
  const { data: sequenceMailbox, error: sequenceError } = await supabaseAdmin()
    .from("sequences")
    .select("mailbox_id")
    .eq("id", sequenceId)
    .maybeSingle();
  if (sequenceError) {
    throw repositoryError(
      "listEnrollmentMessagePreviews",
      sequenceError.message,
    );
  }

  const mailboxId =
    (sequenceMailbox as { mailbox_id: string | null } | null)?.mailbox_id ??
    null;
  let signatureHtml: string | null = null;
  if (mailboxId !== null) {
    const { data: mailbox, error: mailboxError } = await supabaseAdmin()
      .from("mailboxes")
      .select("signature")
      .eq("id", mailboxId)
      .maybeSingle();
    if (mailboxError) {
      throw repositoryError(
        "listEnrollmentMessagePreviews",
        mailboxError.message,
      );
    }
    signatureHtml =
      (mailbox as { signature: string | null } | null)?.signature ?? null;
  }

  return buildEngagementMessages({
    steps,
    templates: (templateResult.data ??
      []) as unknown as EngagementTemplateInput[],
    messages: (messageResult.data ??
      []) as unknown as EngagementMessageInput[],
    overrides,
    lead: {
      id: leadId ?? "",
      full_name: lead?.full_name ?? null,
      company: lead?.company ?? null,
      job_title: lead?.job_title ?? null,
    },
    enrollmentActive: row.status === "active",
    signatureHtml,
  });
}
