import "server-only";

import { tool, type ToolSet } from "ai";
import { z } from "zod";

import {
  CHAT_ROW_LIMIT,
  readReplySnippets,
  searchChatCompanies,
  searchChatContacts,
} from "@/lib/supabase/chat";
import { searchTavily } from "@/lib/providers/tavily";
import { redactPersonalDetails } from "./safety";
import { loadDashboard } from "@/lib/supabase/dashboard";
import { listInboxReplies } from "@/lib/supabase/inbox";
import { getLead } from "@/lib/supabase/leads";
import { getListTree } from "@/lib/supabase/lists";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { listQueue } from "@/lib/supabase/queue";
import { listSequencesWithMetrics } from "@/lib/supabase/sequences";
import { getSettings } from "@/lib/supabase/settings";

/**
 * The chatbox's read tools. Its changes are in `actions.ts`; a test pins both
 * lists of names.
 */

const BIO_MAX_CHARS = 600;
const TEXT_MAX_CHARS = 500;
/** Bios are long, so they are sent only for a narrow contact or company search. */
const BIO_ROW_LIMIT = 5;

const filter = (description: string) =>
  z.string().max(200).optional().describe(description);

function clip(value: string | null, max = TEXT_MAX_CHARS): string | null {
  return value === null ? null : value.slice(0, max);
}

function includes(value: string | null, wanted: string | undefined): boolean {
  const needle = wanted?.trim().toLowerCase();
  if (needle === undefined || needle === "") return true;
  return value !== null && value.toLowerCase().includes(needle);
}

function localTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** At most the row limit, with the real total. */
function capped<T>(rows: readonly T[]): { total: number; rows: T[] } {
  return { total: rows.length, rows: rows.slice(0, CHAT_ROW_LIMIT) };
}

/**
 * A failed read answers the model with a fixed sentence: the underlying error
 * text never leaves the server.
 */
async function safely<T>(
  name: string,
  read: () => Promise<T>,
): Promise<T | { error: string }> {
  try {
    return await read();
  } catch (error) {
    console.error(
      `chat tool ${name} failed:`,
      error instanceof Error ? error.name : "unknown error",
    );
    return { error: "This information could not be read right now." };
  }
}

/** Where the read tools get their data. */
export interface ChatDataSource {
  searchContacts: typeof searchChatContacts;
  searchCompanies: typeof searchChatCompanies;
  getContact: (
    id: string,
  ) => Promise<{ full_name: string; company: string | null } | null>;
  getListTree: typeof getListTree;
  listQueue: typeof listQueue;
  listSequences: typeof listSequencesWithMetrics;
  listReplies: () => ReturnType<typeof listInboxReplies>;
  readReplySnippets: typeof readReplySnippets;
  getTimeZone: () => Promise<string>;
  listMailboxes: () => Promise<{ id: string; address: string }[]>;
  loadDashboard: typeof loadDashboard;
}

const repository: ChatDataSource = {
  searchContacts: (filters) => searchChatContacts(filters),
  searchCompanies: (filters) => searchChatCompanies(filters),
  getContact: (id) => getLead(id),
  getListTree: (type) => getListTree(type),
  listQueue: () => listQueue(),
  listSequences: () => listSequencesWithMetrics(),
  listReplies: () => listInboxReplies(null),
  readReplySnippets: (ids) => readReplySnippets(ids),
  getTimeZone: async () => (await getSettings()).timezone,
  listMailboxes: () => listMailboxes(),
  loadDashboard: (input) => loadDashboard(input),
};

export function chatTools(source: ChatDataSource = repository) {
  return {
    search_contacts: tool({
      description:
        "Search saved contacts (people) across every list. Filters are case-insensitive substrings and all must match; with none, returns every contact. Returns the total and up to 50 rows.",
      inputSchema: z.object({
        name: filter("Part of the person's full name"),
        company: filter("Part of the company they work at"),
        job_title: filter("Part of their job title"),
        location: filter(
          'Part of where they are, stored like "Boston, MA"',
        ),
        list: filter("Name of a contact list"),
        page: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("Page of 50 results, to read past the first"),
      }),
      execute: (input) =>
        safely("search_contacts", async () => {
          const { total, rows, note } = await source.searchContacts({
            name: input.name,
            company: input.company,
            jobTitle: input.job_title,
            location: input.location,
            list: input.list,
            page: input.page,
          });
          const withBio = rows.length <= BIO_ROW_LIMIT;
          return {
            total,
            note,
            contacts: rows.map(({ bio, ...contact }) => ({
              ...contact,
              ...(withBio ? { bio: clip(bio, BIO_MAX_CHARS) } : {}),
            })),
          };
        }),
    }),

    research_contact: tool({
      description:
        "Search the web for information about one person already saved in Levyr (id from search_contacts). Paid; use only when the owner wants information Levyr does not hold. Saves nothing.",
      inputSchema: z.object({ contact_id: z.uuid() }),
      execute: (input) =>
        safely("research_contact", async () => {
          // The query comes from the saved record, never from the model.
          const contact = await source.getContact(input.contact_id);
          if (contact === null) {
            return { error: "That person is not saved in Levyr." };
          }
          const { results } = await searchTavily({
            query: [`"${contact.full_name}"`, contact.company?.trim()]
              .filter(Boolean)
              .join(" "),
            maxResults: 5,
          });
          return {
            about: contact.full_name,
            results: results.map((result) => ({
              title: redactPersonalDetails(result.title).slice(0, 200),
              url: result.url,
              text: clip(redactPersonalDetails(result.content)),
            })),
          };
        }),
    }),

    search_companies: tool({
      description:
        "Search saved companies across every list. Filters are case-insensitive substrings and all must match; with none, returns every company. Returns the total and up to 50 rows.",
      inputSchema: z.object({
        name: filter("Part of the company name"),
        location: filter('Part of its location, stored like "Boston, MA"'),
        tag: filter("A company tag"),
        list: filter("Name of a company list"),
      }),
      execute: (input) =>
        safely("search_companies", async () => {
          const { total, rows, note } = await source.searchCompanies(input);
          const withBio = rows.length <= BIO_ROW_LIMIT;
          return {
            total,
            note,
            companies: rows.map(({ bio, ...company }) => ({
              ...company,
              ...(withBio ? { bio: clip(bio, BIO_MAX_CHARS) } : {}),
            })),
          };
        }),
    }),

    list_lists: tool({
      description:
        "All contact lists and company lists, with their folder and member count.",
      inputSchema: z.object({}),
      execute: () =>
        safely("list_lists", async () => {
          const trees = await Promise.all(
            (["leads", "companies"] as const).map(async (type) => ({
              type: type === "leads" ? "contacts" : "companies",
              tree: await source.getListTree(type),
            })),
          );
          return capped(
            trees.flatMap(({ type, tree }) =>
              [
                ...tree.folders.flatMap(({ folder, lists }) =>
                  lists.map((list) => ({ list, folder: folder.name })),
                ),
                ...tree.unfiled.map((list) => ({ list, folder: null })),
              ].map(({ list, folder }) => ({
                name: list.name,
                type,
                folder,
                members: list.member_count ?? 0,
              })),
            ),
          );
        }),
    }),

    get_queue: tool({
      description:
        "Emails waiting to be sent: scheduled, sending and failed, with the reason each has not gone out. Soonest first.",
      inputSchema: z.object({
        status: z.enum(["scheduled", "sending", "failed"]).optional(),
        sequence: filter("Part of a signal name"),
        contact: filter("Part of a recipient's name or email address"),
      }),
      execute: (input) =>
        safely("get_queue", async () => {
          const queue = await source.listQueue();
          const matching = queue.rows.filter(
            (row) =>
              (input.status === undefined || row.status === input.status) &&
              includes(row.sequenceName, input.sequence) &&
              (includes(row.leadName, input.contact) ||
                includes(row.email, input.contact)),
          );
          const { total, rows } = capped(matching);
          return {
            total,
            time_zone: queue.timeZone,
            emails: rows.map((row) => ({
              contact: row.leadName,
              email: row.email,
              sequence: row.sequenceName,
              step: row.stepPosition + 1,
              mailbox: row.mailboxAddress,
              due: localTime(row.dueAt, queue.timeZone),
              status: row.status,
              reason: row.reason,
            })),
          };
        }),
    }),

    list_sequences: tool({
      description:
        "Email signals, newest first, with status and counts of sent, scheduled, opened and replied.",
      inputSchema: z.object({ name: filter("Part of a signal name") }),
      execute: (input) =>
        safely("list_sequences", async () => {
          const sequences = await source.listSequences();
          const { total, rows } = capped(
            sequences.filter((row) => includes(row.name, input.name)),
          );
          return {
            total,
            sequences: rows.map((row) => ({
              name: row.name,
              status: row.status,
              current_state: row.current_state,
              paused: row.paused_at !== null,
              launched_at: row.launched_at,
              metrics: row.metrics,
            })),
          };
        }),
    }),

    list_replies: tool({
      description:
        "Replies received to signal emails, newest first, one per conversation, with a short snippet of the reply.",
      inputSchema: z.object({
        sequence: filter("Part of a signal name"),
        contact: filter("Part of the sender's name or email address"),
      }),
      execute: (input) =>
        safely("list_replies", async () => {
          const [replies, timeZone] = await Promise.all([
            source.listReplies(),
            source.getTimeZone(),
          ]);
          const { total, rows } = capped(
            replies.filter(
              (reply) =>
                includes(reply.sequenceName, input.sequence) &&
                (includes(reply.senderName, input.contact) ||
                  includes(reply.senderEmail, input.contact)),
            ),
          );
          const snippets = await source.readReplySnippets(
            rows.map((row) => row.id),
          );
          return {
            total,
            time_zone: timeZone,
            replies: rows.map((row) => ({
              from_name: row.senderName,
              from_email: row.senderEmail,
              sequence: row.sequenceName,
              received: localTime(row.occurredAt, timeZone),
              unread: row.unread,
              snippet: clip(snippets.get(row.id) ?? null),
            })),
          };
        }),
    }),

    get_stats: tool({
      description:
        "Outreach statistics for a rolling window ending today: the past 7 days (week), past 30 days (month) or past 12 months, this one included (year). Returns contacts added, emails sent, opened and replied with rates, and a sent/opened/replied trend over the same window (daily, or monthly for year), plus current active signals, sent today and queued.",
      inputSchema: z.object({
        view: z.enum(["week", "month", "year"]),
        mailbox: filter(
          "A sending mailbox address, to count only its email; omit for all",
        ),
      }),
      execute: (input) =>
        safely("get_stats", async () => {
          let mailboxId: string | null = null;
          const wanted = input.mailbox?.trim().toLowerCase();
          if (wanted !== undefined && wanted !== "") {
            const mailboxes = await source.listMailboxes();
            const mailbox = mailboxes.find(
              (item) => item.address.toLowerCase() === wanted,
            );
            if (mailbox === undefined) {
              return {
                error: `No mailbox has that address. Mailboxes: ${mailboxes.map((item) => item.address).join(", ") || "none"}.`,
              };
            }
            mailboxId = mailbox.id;
          }

          const data = await source.loadDashboard({
            view: input.view,
            mailboxId,
          });
          return {
            view: data.view,
            time_zone: data.timeZone,
            mailbox: wanted === undefined || wanted === "" ? "all" : wanted,
            period: data.period,
            current: data.current,
            trend: data.trend,
          };
        }),
    }),
  } satisfies ToolSet;
}
