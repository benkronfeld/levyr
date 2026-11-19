import "server-only";

import { computeOpenRates } from "@/lib/templates/open-rate";
import type {
  TemplateCreateInput,
  TemplateUpdateInput,
} from "@/lib/templates/schema";
import type { TemplateOpenRate, TemplateRow } from "@/lib/templates/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { DataError, isForeignKeyViolation } from "@/lib/supabase/pg-errors";

const TEMPLATE_COLUMNS = "id,name,subject,body,created_at";

/** PostgREST rejects very long `in.(...)` lists; keep each request modest. */
const IN_BATCH_SIZE = 100;

/**
 * Supabase caps every response at the project's Max Rows (1000 by default) with
 * no error, so each batch is paged until a short page guarantees completion.
 */
const PAGE_SIZE = 1_000;

/** The template row before open rates are attached. */
type TemplateBaseRow = Omit<TemplateRow, "open_rate">;

interface StepRecord {
  id: string;
  template_id: string | null;
}

interface SentMessageRecord {
  id: string;
  step_id: string;
}

interface OpenEventRecord {
  message_id: string | null;
}

interface OpenMessage {
  id: string;
  template_id: string;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

function emptyOpenRate(): TemplateOpenRate {
  return { sent: 0, opened: 0, rate: null };
}

/**
 * Runs one `.in()` query per batch of ids and pages each batch with
 * `[from, to]` so the response cap cannot silently drop rows. Any batch
 * failure aborts the operation.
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

function unique(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

/**
 * Attaches `open_rate` to template rows with four batched queries (never per
 * template, no RPC, no nested PostgREST filters):
 *
 *   templates.id <- sequence_steps.template_id
 *                <- messages.step_id (status = 'sent')
 *                <- events.message_id (type = 'open')
 *
 * A step carrying `subject_override`/`body_override` still attributes its
 * messages to the step's `template_id`, so overrides do not detach sends from
 * their template. The denominator is distinct messages with `status = 'sent'`;
 * the numerator is those with at least one open event, `probable_proxy` opens
 * included. An empty result at any hop short-circuits: every remaining
 * template gets the zero shape.
 */
async function hydrateOpenRates(
  rows: readonly TemplateBaseRow[],
  operation: string,
): Promise<TemplateRow[]> {
  const zeroShape = (): TemplateRow[] =>
    rows.map((row) => ({ ...row, open_rate: emptyOpenRate() }));

  if (rows.length === 0) return [];

  const templateIds = unique(rows.map((row) => row.id));

  const steps = await selectInBatches<StepRecord>(
    templateIds,
    operation,
    (batch, from, to) =>
      supabaseAdmin()
        .from("sequence_steps")
        .select("id,template_id")
        .in("template_id", batch)
        .order("id", { ascending: true })
        .range(from, to),
  );

  const templateIdByStep = new Map<string, string>();
  for (const step of steps) {
    if (step.template_id !== null) {
      templateIdByStep.set(step.id, step.template_id);
    }
  }
  if (templateIdByStep.size === 0) return zeroShape();

  const messages = await selectInBatches<SentMessageRecord>(
    unique([...templateIdByStep.keys()]),
    operation,
    (batch, from, to) =>
      supabaseAdmin()
        .from("messages")
        .select("id,step_id")
        .in("step_id", batch)
        .eq("status", "sent")
        .order("id", { ascending: true })
        .range(from, to),
  );

  const sentMessages: OpenMessage[] = [];
  for (const message of messages) {
    const templateId = templateIdByStep.get(message.step_id);
    if (templateId !== undefined) {
      sentMessages.push({ id: message.id, template_id: templateId });
    }
  }
  if (sentMessages.length === 0) return zeroShape();

  const events = await selectInBatches<OpenEventRecord>(
    unique(sentMessages.map((message) => message.id)),
    operation,
    (batch, from, to) =>
      supabaseAdmin()
        .from("events")
        .select("message_id")
        .in("message_id", batch)
        .eq("type", "open")
        .order("id", { ascending: true })
        .range(from, to),
  );

  const openMessageIds = new Set<string>();
  for (const event of events) {
    if (event.message_id !== null) openMessageIds.add(event.message_id);
  }

  const rates = computeOpenRates(templateIds, sentMessages, openMessageIds);

  return rows.map((row) => ({
    ...row,
    open_rate: rates.get(row.id) ?? emptyOpenRate(),
  }));
}

/** Every template, sorted by name then id, with its open rate attached. */
/**
 * Every template, sorted by name then id. Pages past the response cap like the
 * open-rate helper; `withRates: false` skips the three extra query chains when
 * the caller (the list page) does not display open rates.
 */
export async function listTemplates(
  options: { withRates?: boolean } = {},
): Promise<TemplateRow[]> {
  const rows: TemplateBaseRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("templates")
      .select(TEMPLATE_COLUMNS)
      // Newest first so a template just created lands at the top. Names are
      // not unique and `created_at` is nullable, so nulls sort last and the id
      // breaks ties for stable pagination.
      .order("created_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw repositoryError("listTemplates", error.message);

    const page = (data ?? []) as unknown as TemplateBaseRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  if (options.withRates === false) {
    return rows.map((row) => ({ ...row, open_rate: emptyOpenRate() }));
  }

  return hydrateOpenRates(rows, "listTemplates");
}

/** A single template with its open rate attached, or null when missing. */
export async function getTemplate(id: string): Promise<TemplateRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("templates")
    .select(TEMPLATE_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw repositoryError("getTemplate", error.message);
  if (data === null) return null;

  const [template] = await hydrateOpenRates(
    [data as unknown as TemplateBaseRow],
    "getTemplate",
  );
  return template ?? null;
}

/** Inserts the template, then reads it back so open rates are attached. */
export async function createTemplate(
  input: TemplateCreateInput,
): Promise<TemplateRow> {
  const { data, error } = await supabaseAdmin()
    .from("templates")
    .insert({ name: input.name, subject: input.subject, body: input.body })
    .select("id")
    .single();

  if (error) throw repositoryError("createTemplate", error.message);

  const id = (data as unknown as { id: string }).id;
  const template = await getTemplate(id);
  if (template === null) {
    throw repositoryError(
      "createTemplate",
      "inserted template could not be read back",
    );
  }
  return template;
}

/**
 * Updates the provided fields only. An empty patch just verifies existence,
 * so the route schema's "provide a field" rule is the only place that rejects
 * no-op updates. Returns null when the id does not exist.
 */
export async function updateTemplate(
  id: string,
  input: TemplateUpdateInput,
): Promise<TemplateRow | null> {
  const patch: { name?: string; subject?: string | null; body?: string } = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.subject !== undefined) patch.subject = input.subject;
  if (input.body !== undefined) patch.body = input.body;

  if (Object.keys(patch).length === 0) return getTemplate(id);

  const { data, error } = await supabaseAdmin()
    .from("templates")
    .update(patch)
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) throw repositoryError("updateTemplate", error.message);
  if (data === null) return null;

  return getTemplate(id);
}

/**
 * Deletes a template; false when the id does not exist. `sequence_steps`
 * references templates with the default `no action`, so a template still used
 * by a step fails the delete and surfaces as `template_in_use` (409).
 */
export async function deleteTemplate(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("templates")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (isForeignKeyViolation(error)) {
      throw new DataError("template_in_use");
    }
    throw repositoryError("deleteTemplate", error.message);
  }

  return data !== null;
}
