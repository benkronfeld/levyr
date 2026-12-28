/**
 * The chat's changes on the demo: made to the server's copy of the snapshot,
 * so later reads in the same question see them, and listed for the tab.
 */

import type { ChatActionStore } from "@/lib/chat/actions";

import type { ChatSnapshot } from "./chat-source";
import type { DemoChatOp } from "./types";

export function demoActionStore(
  snapshot: ChatSnapshot,
  ops: DemoChatOp[],
): ChatActionStore {
  const lead = (id: string) => snapshot.leads.find((row) => row.id === id);

  return {
    listLists: async (type) =>
      snapshot.lists.filter((list) => list.type === type),
    createList: async ({ name, type }) => {
      const list = { id: crypto.randomUUID(), name, type };
      snapshot.lists.push({ ...list, folder_id: null, position: null });
      ops.push({ op: "create_list", ...list });
      return list;
    },
    addListMember: async (listId, leadId) => {
      const row = lead(leadId);
      if (row === undefined) return null;
      if (!row.list_ids.includes(listId)) row.list_ids.push(listId);
      ops.push({ op: "add_member", list_id: listId, lead_id: leadId });
      return true;
    },
    removeListMember: async (listId, leadId) => {
      const row = lead(leadId);
      if (row === undefined) return null;
      row.list_ids = row.list_ids.filter((id) => id !== listId);
      ops.push({ op: "remove_member", list_id: listId, lead_id: leadId });
      return true;
    },
    updateLead: async (leadId, input) => {
      const row = lead(leadId);
      if (row === undefined || !input.priority) return null;
      row.priority = input.priority;
      ops.push({
        op: "set_priority",
        lead_id: leadId,
        priority: input.priority,
      });
      return true;
    },
    // Tag ids are their names here; the tab has the real ones.
    createOrGetTag: async (name) => ({ tag: { id: name, name } }),
    addCompanyTag: async (companyId, tag) => {
      const company = snapshot.companies.find((row) => row.id === companyId);
      if (company === undefined) return null;
      if (!company.tags.includes(tag)) company.tags.push(tag);
      ops.push({ op: "tag_company", company_id: companyId, tag });
      return true;
    },
    createTemplate: async (input) => {
      ops.push({ op: "create_template", input });
    },
    listSequences: async () => snapshot.sequences,
    pauseSequence: async (id) => {
      const sequence = snapshot.sequences.find((row) => row.id === id);
      if (sequence) sequence.paused_at ??= new Date().toISOString();
      ops.push({ op: "pause_sequence", id });
    },
  };
}
