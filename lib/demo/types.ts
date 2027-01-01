/**
 * The public demo's whole data set, held in the visitor's tab. Client-safe.
 */

import type { ChatResponse } from "@/lib/chat/schema";
import type { StoredTurn } from "@/lib/chat/history";
import type { CompanyLogos, CompanyRow } from "@/lib/companies/types";
import type { Profile, ProfileDocument } from "@/lib/account/types";
import type { MailboxPublic } from "@/lib/gmail/types";
import type { ThreadView } from "@/lib/inbox/types";
import type { LeadPriority, LeadRow } from "@/lib/leads/types";
import type { AudienceList, Folder } from "@/lib/lists/types";
import type {
  SequenceRow,
  SequenceStepOverrideRow,
  SequenceStepRow,
} from "@/lib/sequences/types";
import type { SettingsRow } from "@/lib/supabase/settings";
import type { Tag } from "@/lib/tags/types";
import type { TemplateCreateInput } from "@/lib/templates/schema";
import type { TemplateRow } from "@/lib/templates/types";

/** `sending_status` is derived from enrollments, as in production. */
export type DemoLead = Omit<LeadRow, "sending_status">;

/** `open_rate` is derived from messages and events. */
export type DemoTemplate = Omit<TemplateRow, "open_rate">;

export interface DemoEnrollment {
  id: string;
  sequence_id: string;
  /** Null once the lead has been deleted. */
  lead_id: string | null;
  status: "active" | "replied" | "bounced" | "completed" | "stopped";
}

export interface DemoMessage {
  id: string;
  enrollment_id: string;
  sequence_id: string;
  step_position: number;
  mailbox_id: string;
  to_email: string;
  status: "scheduled" | "sending" | "sent" | "failed" | "cancelled";
  scheduled_at: string;
  sent_at: string | null;
  subject: string;
  html: string;
  text: string;
  thread_id: string | null;
  error: string | null;
}

export interface DemoEvent {
  id: string;
  enrollment_id: string;
  message_id: string;
  type: "open" | "reply" | "bounce";
  occurred_at: string;
  snippet: string | null;
  probable_proxy: boolean;
}

/**
 * Array order is display order: `leads`, `companies` and `templates` are
 * reordered by reordering the array, and the first template is the default.
 */
export interface NetworkData {
  folders: Folder[];
  lists: AudienceList[];
  leads: DemoLead[];
  companies: CompanyRow[];
  tags: Tag[];
  /** Company logos, keyed by `logoKey`. */
  logos: CompanyLogos;
  templates: DemoTemplate[];
}

export interface SettingsData {
  mailboxes: MailboxPublic[];
  settings: SettingsRow;
  profile: Profile;
  documents: ProfileDocument[];
}

export interface OutreachData {
  sequences: SequenceRow[];
  steps: SequenceStepRow[];
  overrides: SequenceStepOverrideRow[];
  enrollments: DemoEnrollment[];
  messages: DemoMessage[];
  events: DemoEvent[];
  threads: ThreadView[];
  /** Thread id to the ISO time it was last opened. */
  threadReads: Record<string, string>;
  /** Thread id to the ISO time it was deleted from the Inbox. */
  threadHidden: Record<string, string>;
}

/** A saved Dashboard chat; newest first in the array. */
export interface DemoChat {
  id: string;
  title: string;
  turns: StoredTurn[];
  /** By proposal id: what approving it repeats, and then reports. */
  proposals?: Record<string, { ops: DemoChatOp[]; done: string[] }>;
}

export interface DemoState extends NetworkData, SettingsData, OutreachData {
  chats: DemoChat[];
}

/**
 * A change the chat made to the server's copy of the snapshot, for the tab to
 * repeat. Ids of new lists are placeholders until the tab creates them.
 */
export type DemoChatOp =
  | { op: "create_list"; id: string; name: string; type: "leads" | "companies" }
  | { op: "add_member" | "remove_member"; list_id: string; lead_id: string }
  | { op: "set_priority"; lead_id: string; priority: LeadPriority }
  | { op: "tag_company"; company_id: string; tag: string }
  | { op: "create_template"; input: TemplateCreateInput }
  | { op: "pause_sequence"; id: string };

/** What `POST /api/demo/chat` answers. */
export type DemoChatResponse = ChatResponse & {
  ops?: DemoChatOp[];
  /** With `ops`: what approving them will do. */
  plan?: string[];
};
