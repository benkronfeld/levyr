import "server-only";

import { tool, type ToolSet } from "ai";
import { z } from "zod";

import { leadUpdateSchema } from "@/lib/leads/schema";
import { LEAD_PRIORITIES } from "@/lib/leads/types";
import { addCompanyTag } from "@/lib/supabase/companies";
import { updateLead } from "@/lib/supabase/leads";
import {
  addListMember,
  createList,
  listLists,
  removeListMember,
} from "@/lib/supabase/lists";
import {
  listSequencesWithMetrics,
  pauseSequence,
} from "@/lib/supabase/sequences";
import { createOrGetTag } from "@/lib/supabase/tags";
import { createTemplate } from "@/lib/supabase/templates";
import {
  templateCreateSchema,
  type TemplateCreateInput,
} from "@/lib/templates/schema";

import { stripEmDashes } from "./punctuation";

/**
 * The changes the chatbox may make (M15). Every one is additive or reversible:
 * nothing here sends, launches, resumes, deletes or adds people or companies.
 */

/** Plain text to the composer's HTML; the model's text is never markup. */
export function textToHtml(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll("\n", "<br>"),
    )
    .map((paragraph) => `<p>${paragraph}</p>`)
    .join("");
}

/** What the actions read and write: the database, or a demo visitor's tab. */
export interface ChatActionStore {
  listLists: (
    type: "leads" | "companies",
  ) => Promise<{ id: string; name: string }[]>;
  createList: (input: Parameters<typeof createList>[0]) => Promise<unknown>;
  addListMember: (listId: string, contactId: string) => Promise<unknown>;
  removeListMember: (listId: string, contactId: string) => Promise<unknown>;
  updateLead: (
    id: string,
    input: Parameters<typeof updateLead>[1],
  ) => Promise<unknown>;
  createOrGetTag: (
    name: string,
  ) => Promise<{ tag: { id: string; name: string } }>;
  addCompanyTag: (companyId: string, tagId: string) => Promise<unknown>;
  createTemplate: (input: TemplateCreateInput) => Promise<unknown>;
  listSequences: () => Promise<{ id: string; name: string; status: string }[]>;
  pauseSequence: (id: string) => Promise<unknown>;
}

const repository: ChatActionStore = {
  listLists: (type) => listLists(type),
  createList: (input) => createList(input),
  addListMember: (listId, id) => addListMember(listId, id),
  removeListMember: (listId, id) => removeListMember(listId, id),
  updateLead: (id, input) => updateLead(id, input),
  createOrGetTag: (name) => createOrGetTag(name),
  addCompanyTag: (companyId, tagId) => addCompanyTag(companyId, tagId),
  createTemplate: (input) => createTemplate(input),
  listSequences: () => listSequencesWithMetrics(),
  pauseSequence: (id) => pauseSequence(id),
};

/** What one question changed, shown to the owner whatever the model says. */
export interface ActionLog {
  actions: string[];
  /**
   * Given where changes wait for the owner's approval: filled with what each
   * one will do, and the model is told that nothing has happened yet.
   */
  plan?: string[];
  /** Called after each line is logged. */
  onDid?: () => void;
}

const MAX_IDS = 50;

const ids = z.array(z.uuid()).min(1).max(MAX_IDS);
const name = z.string().trim().min(1).max(200);
const listType = z.enum(["contacts", "companies"]);

function toType(value: z.infer<typeof listType>) {
  return value === "contacts" ? ("leads" as const) : ("companies" as const);
}

const noList = (wanted: string) => ({
  error: `There is no list named "${wanted}". Create it first or use an existing name.`,
});

/** Applies `change` to each id, counting what worked. */
async function each(
  values: readonly string[],
  change: (value: string) => Promise<unknown>,
): Promise<{ done: number; failed: number }> {
  let done = 0;
  let failed = 0;
  for (const value of values) {
    try {
      if ((await change(value)) === null) failed += 1;
      else done += 1;
    } catch {
      failed += 1;
    }
  }
  return { done, failed };
}

const count = (n: number, noun: string, plural = `${noun}s`) =>
  `${n} ${n === 1 ? noun : plural}`;
const failures = (failed: number) => (failed > 0 ? ` (${failed} failed)` : "");

async function safely<T>(
  label: string,
  run: () => Promise<T>,
): Promise<T | { error: string }> {
  try {
    return await run();
  } catch (error) {
    console.error(
      `chat action ${label} failed:`,
      error instanceof Error ? error.name : "unknown error",
    );
    return { error: "That could not be done." };
  }
}

export function chatActions(
  log: ActionLog,
  store: ChatActionStore = repository,
) {
  async function findList(wanted: string, type: "leads" | "companies") {
    const needle = wanted.trim().toLowerCase();
    const lists = await store.listLists(type);
    return lists.find((list) => list.name.toLowerCase() === needle) ?? null;
  }

  const did = (summary: string, plan: string) => {
    log.actions.push(summary);
    if (log.plan === undefined) return { done: summary };
    log.plan.push(plan);
    log.onDid?.();
    return {
      prepared: plan,
      note: "Not done yet. It waits for the owner to press Approve.",
    };
  };

  return {
    create_list: tool({
      description:
        "Create a contact list or company list. Reuses a list that already has the name.",
      inputSchema: z.object({ name, type: listType }),
      execute: (input) =>
        safely("create_list", async () => {
          const type = toType(input.type);
          if ((await findList(input.name, type)) !== null) {
            return { done: `The list "${input.name}" already exists.` };
          }
          await store.createList({ name: input.name, type });
          return did(
            `Created the ${input.type} list "${input.name}"`,
            `Create the ${input.type} list "${input.name}"`,
          );
        }),
    }),

    organize_contacts: tool({
      description:
        "Add saved contacts (ids from search_contacts) to a list, move them from one list to another, or set their priority.",
      inputSchema: z.object({
        contact_ids: ids,
        add_to_list: name.optional(),
        remove_from_list: name
          .optional()
          .describe("Only with add_to_list, to move contacts"),
        priority: z.enum(LEAD_PRIORITIES).optional(),
      }),
      execute: (input) =>
        safely("organize_contacts", async () => {
          const results: unknown[] = [];
          // Removing alone could strand a contact in no list at all.
          if (input.remove_from_list !== undefined && !input.add_to_list) {
            return { error: "Removing from a list needs add_to_list as well." };
          }
          if (input.add_to_list !== undefined) {
            const target = await findList(input.add_to_list, "leads");
            if (target === null) return noList(input.add_to_list);
            let source = null;
            if (input.remove_from_list !== undefined) {
              source = await findList(input.remove_from_list, "leads");
              if (source === null) return noList(input.remove_from_list);
            }
            const { done, failed } = await each(
              input.contact_ids,
              async (id) => {
                await store.addListMember(target.id, id);
                if (source !== null && source.id !== target.id) {
                  await store.removeListMember(source.id, id);
                }
              },
            );
            const [verb, will] =
              source === null ? ["Added", "Add"] : ["Moved", "Move"];
            if (done > 0) {
              const what = `${count(done, "contact")} to "${target.name}"`;
              results.push(
                did(`${verb} ${what}${failures(failed)}`, `${will} ${what}`),
              );
            } else results.push({ error: "No contact could be added." });
          }

          const update = {
            ...(input.priority ? { priority: input.priority } : {}),
          };
          if (Object.keys(update).length > 0) {
            const { done, failed } = await each(input.contact_ids, (id) =>
              store.updateLead(id, leadUpdateSchema.parse(update)),
            );
            if (done > 0) {
              const what = `${Object.keys(update).join(" and ")} on ${count(done, "contact")}`;
              results.push(
                did(`Set ${what}${failures(failed)}`, `Set ${what}`),
              );
            } else results.push({ error: "No contact could be updated." });
          }
          return { results };
        }),
    }),

    tag_companies: tool({
      description:
        "Apply a tag to saved companies (ids from search_companies).",
      inputSchema: z.object({
        company_ids: ids,
        tag: z.string().trim().min(1).max(50),
      }),
      execute: (input) =>
        safely("tag_companies", async () => {
          const { tag } = await store.createOrGetTag(input.tag);
          const { done, failed } = await each(input.company_ids, (id) =>
            store.addCompanyTag(id, tag.id),
          );
          if (done === 0) return { error: "No company could be tagged." };
          const what = `${count(done, "company", "companies")} "${tag.name}"`;
          return did(`Tagged ${what}${failures(failed)}`, `Tag ${what}`);
        }),
    }),

    create_template: tool({
      description:
        "Save an email draft as a new template. Plain text body; may use {{first_name|there}}, {{company}}, {{job_title}}. Leave the subject empty for a follow-up that replies in the same thread.",
      inputSchema: z.object({
        name,
        subject: z.string().max(200).optional(),
        body: z.string().trim().min(1).max(5_000),
      }),
      execute: (input) =>
        safely("create_template", async () => {
          await store.createTemplate(
            templateCreateSchema.parse({
              name: stripEmDashes(input.name),
              subject: stripEmDashes(input.subject ?? ""),
              body: textToHtml(stripEmDashes(input.body)),
            }),
          );
          const saved = stripEmDashes(input.name);
          return did(
            `Saved the template "${saved}"`,
            `Save the template "${saved}"`,
          );
        }),
    }),

    pause_sequence: tool({
      description: "Pause a running signal by its exact name.",
      inputSchema: z.object({ sequence: name }),
      execute: (input) =>
        safely("pause_sequence", async () => {
          const needle = input.sequence.toLowerCase();
          const matches = (await store.listSequences()).filter(
            (row) =>
              row.name.toLowerCase() === needle && row.status === "active",
          );
          if (matches.length !== 1) {
            return { error: "No single running signal has that name." };
          }
          await store.pauseSequence(matches[0].id);
          return did(
            `Paused the signal "${matches[0].name}"`,
            `Pause the signal "${matches[0].name}"`,
          );
        }),
    }),
  } satisfies ToolSet;
}
