import "server-only";

import { computeOpenRates } from "@/lib/templates/open-rate";
import type {
  TemplateCreateInput,
  TemplateUpdateInput,
} from "@/lib/templates/schema";
import type { TemplateOpenRate, TemplateRow } from "@/lib/templates/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { selectInBatches } from "@/lib/supabase/batch";
import { DataError, isForeignKeyViolation } from "@/lib/supabase/pg-errors";

const TEMPLATE_COLUMNS = "id,name,subject,body,created_at";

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

/**
 * Every template in the Templates-page order: manual `position` first
 * (`0..n-1`, rewritten by a drag), then the newest-first fallback for rows
 * that have never been positioned. The first row is the default template; a
 * newly created template lands directly below it. Pages past the response cap
 * like the open-rate helper; `withRates: false` skips the three extra query
 * chains when the caller (the list page) does not display open rates.
 */
export async function listTemplates(
  options: { withRates?: boolean } = {},
): Promise<TemplateRow[]> {
  const rows: TemplateBaseRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("templates")
      .select(TEMPLATE_COLUMNS)
      .order("position", { ascending: true, nullsFirst: false })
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

/** Best-effort removal of a just-inserted row whose placement failed. */
async function discardTemplate(id: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("templates")
    .delete()
    .eq("id", id);
  if (error) {
    // The caller still rethrows the original failure; surface the stray row
    // rather than hiding it.
    console.error("discardTemplate failed:", error.message);
  }
}

/**
 * Inserts the template directly below the default (the current first row),
 * leaving the default unchanged, then reads it back so open rates are
 * attached. When there are no templates the new one simply becomes the first
 * row (and thus the default).
 */
export async function createTemplate(
  input: TemplateCreateInput,
): Promise<TemplateRow> {
  // Read the current order first: the first row is the default and keeps its
  // place, while the new template goes immediately beneath it.
  const existing = await listTemplates({ withRates: false });
  const defaultId = existing[0]?.id ?? null;

  const { data, error } = await supabaseAdmin()
    .from("templates")
    // Position 1 rests the row below the default; the reorder below rewrites
    // the whole list to 0..n-1 once the row has an id. With no templates the
    // row starts at 0 and needs no reorder.
    .insert({
      name: input.name,
      subject: input.subject,
      body: input.body,
      position: defaultId === null ? 0 : 1,
    })
    .select("id")
    .single();

  if (error) throw repositoryError("createTemplate", error.message);

  const id = (data as unknown as { id: string }).id;

  if (defaultId !== null) {
    const orderedIds = [
      defaultId,
      id,
      ...existing.slice(1).map((row) => row.id),
    ];

    try {
      const placed = await reorderTemplates(orderedIds);
      if (!placed) {
        throw repositoryError(
          "createTemplate",
          "template order could not be saved",
        );
      }
    } catch (error) {
      // Never leave the new template resting at an unconfirmed position.
      await discardTemplate(id);
      throw error;
    }
  }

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
 * Rewrites the whole Templates-page order from a complete id array. The RPC
 * validates the set under a lock and writes `position = 0..n-1`, so a stale
 * client cannot reorder a partial or changed list. False means the submitted
 * set did not match the live templates.
 */
export async function reorderTemplates(
  ids: readonly string[],
): Promise<boolean> {
  const { error } = await supabaseAdmin().rpc("reorder_templates", {
    p_template_ids: [...ids],
  });

  if (error) {
    if (error.code === "22023") return false;
    throw repositoryError("reorderTemplates", error.message);
  }

  return true;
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
