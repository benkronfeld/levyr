import "server-only";

import { leadUpdateSchema } from "@/lib/leads/schema";
import { addCompanyTag, getCompany } from "@/lib/supabase/companies";
import { getLead, updateLead } from "@/lib/supabase/leads";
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

import type { ChatActionStore } from "./actions";
import type { ChatOp } from "./ops";

/** Reads the database and writes nothing: each change is recorded in `ops`. */
export function recordingStore(ops: ChatOp[]): ChatActionStore {
  const created: { id: string; name: string; type: "leads" | "companies" }[] =
    [];

  return {
    listLists: async (type) => [
      ...(await listLists(type)),
      ...created.filter((list) => list.type === type),
    ],
    createList: async ({ name, type }) => {
      const list = { id: crypto.randomUUID(), name, type };
      created.push(list);
      ops.push({ op: "create_list", ...list });
      return list;
    },
    addListMember: async (listId, leadId) => {
      if ((await getLead(leadId)) === null) return null;
      ops.push({ op: "add_member", list_id: listId, lead_id: leadId });
      return true;
    },
    removeListMember: async (listId, leadId) => {
      ops.push({ op: "remove_member", list_id: listId, lead_id: leadId });
      return true;
    },
    updateLead: async (leadId, input) => {
      if (!input.priority || (await getLead(leadId)) === null) return null;
      ops.push({
        op: "set_priority",
        lead_id: leadId,
        priority: input.priority,
      });
      return true;
    },
    // The tag is created on approval, so its name stands in for its id.
    createOrGetTag: async (name) => ({ tag: { id: name, name } }),
    addCompanyTag: async (companyId, tag) => {
      if ((await getCompany(companyId)) === null) return null;
      ops.push({ op: "tag_company", company_id: companyId, tag });
      return true;
    },
    createTemplate: async (input) => {
      ops.push({ op: "create_template", input });
    },
    listSequences: () => listSequencesWithMetrics(),
    pauseSequence: async (id) => {
      ops.push({ op: "pause_sequence", id });
    },
  };
}

/** Makes the approved changes, in order. Returns the ones that failed. */
export async function applyChatOps(ops: readonly ChatOp[]): Promise<ChatOp[]> {
  const listIds = new Map<string, string>();
  const real = (id: string) => listIds.get(id) ?? id;
  /** A move whose add failed keeps the contact where it was. */
  const notAdded = new Set<string>();
  const failed: ChatOp[] = [];

  for (const op of ops) {
    if (
      op.op === "remove_member" &&
      notAdded.has(`${op.group}:${op.lead_id}`)
    ) {
      // Skipped, so this half of the move did not happen either.
      failed.push(op);
      continue;
    }
    try {
      if (op.op === "create_list") {
        const list = await createList({ name: op.name, type: op.type });
        listIds.set(op.id, list.id);
      } else if (op.op === "add_member") {
        await addListMember(real(op.list_id), op.lead_id);
      } else if (op.op === "remove_member") {
        await removeListMember(real(op.list_id), op.lead_id);
      } else if (op.op === "set_priority") {
        const update = leadUpdateSchema.parse({ priority: op.priority });
        if ((await updateLead(op.lead_id, update)) === null) failed.push(op);
      } else if (op.op === "tag_company") {
        const { tag } = await createOrGetTag(op.tag);
        await addCompanyTag(op.company_id, tag.id);
      } else if (op.op === "create_template") {
        await createTemplate(op.input);
      } else if (op.op === "pause_sequence") {
        if ((await pauseSequence(op.id)) === null) failed.push(op);
      }
    } catch (error) {
      console.error(
        `chat change ${op.op} failed:`,
        error instanceof Error ? error.name : "unknown error",
      );
      if (op.op === "add_member") notAdded.add(`${op.group}:${op.lead_id}`);
      failed.push(op);
    }
  }
  return failed;
}
