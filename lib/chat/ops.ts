/**
 * A change the chat prepared, applied only when the owner approves it. Ids of
 * new lists are placeholders until the list is created. Client-safe.
 */

import type { LeadPriority } from "@/lib/leads/types";
import type { TemplateCreateInput } from "@/lib/templates/schema";

export type ChatOp = {
  /** Which of the proposal's lines this op belongs to. */
  group?: number;
} & (
  | { op: "create_list"; id: string; name: string; type: "leads" | "companies" }
  | { op: "add_member" | "remove_member"; list_id: string; lead_id: string }
  | { op: "set_priority"; lead_id: string; priority: LeadPriority }
  | { op: "tag_company"; company_id: string; tag: string }
  | { op: "create_template"; input: TemplateCreateInput }
  | { op: "pause_sequence"; id: string }
);
