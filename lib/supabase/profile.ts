import "server-only";

import { emailHtmlToText } from "@/lib/email/text";
import { extractBodies } from "@/lib/gmail/body";
import { parseAddress } from "@/lib/gmail/classify";
import { getThread } from "@/lib/gmail/client";
import type { GmailThreadFullMessage } from "@/lib/gmail/types";
import { isNonHumanReplySender } from "@/lib/inbox/reply";
import { companyContacts } from "@/lib/profile/contacts";
import {
  inboundText,
  mergeHistory,
  selectThreads,
  type SentAnswer,
  type SentEmail,
  type ThreadCandidate,
  type ThreadEmail,
} from "@/lib/profile/history";
import {
  summarizeHistory,
  withCachedSummaries,
} from "@/lib/profile/summarize";
import type {
  CompanyContact,
  CompanyProfile,
  ConversationEntry,
  PersonProfile,
} from "@/lib/profile/types";
import { getMailboxAccess } from "@/lib/spike/access";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { selectInBatches } from "@/lib/supabase/batch";
import { getMailboxAddressSet } from "@/lib/supabase/mailboxes";
import { getSettings } from "@/lib/supabase/settings";

/** PostgREST caps a response at 1,000 rows; these reads page past it. */
const READ_PAGE_SIZE = 1_000;
/** Gmail threads read per popup. */
const THREAD_LIMIT = 15;
const THREAD_CONCURRENCY = 5;

type QueryResult = PromiseLike<{
  data: unknown;
  error: { message: string } | null;
}>;

export async function selectAll<T>(
  operation: string,
  query: (from: number, to: number) => QueryResult,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += READ_PAGE_SIZE) {
    const { data, error } = await query(from, from + READ_PAGE_SIZE - 1);
    if (error) throw new Error(`${operation} failed: ${error.message}`);

    const page = (data as T[] | null) ?? [];
    rows.push(...page);
    if (page.length < READ_PAGE_SIZE) break;
  }
  return rows;
}

/** A many-to-one embed arrives as an object, though the types allow an array. */
function embedded<T>(embed: T | T[] | null): T | null {
  return (Array.isArray(embed) ? embed[0] : embed) ?? null;
}

/** `bio_sources` is jsonb holding URL strings; only http(s) links leave here. */
export function httpSources(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is string =>
      typeof entry === "string" && /^https?:\/\//i.test(entry),
  );
}

async function readListNames(
  table: "lead_list_members" | "company_list_members",
  column: "lead_id" | "company_id",
  id: string,
): Promise<{ id: string; name: string }[]> {
  const rows = await selectAll<{
    list_id: string;
    lists: { name: string } | { name: string }[] | null;
  }>("readListNames", (from, to) =>
    supabaseAdmin()
      .from(table)
      .select("list_id,lists(name)")
      .eq(column, id)
      .order("list_id")
      .range(from, to),
  );

  return rows
    .flatMap((row) => {
      const name = embedded(row.lists)?.name;
      return name === undefined ? [] : [{ id: row.list_id, name }];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

type SequenceEmbed = { name: string; mailbox_id: string | null };

interface EnrollmentRecord {
  id: string;
  lead_id: string;
  sequences: SequenceEmbed | SequenceEmbed[] | null;
}

interface MessageRecord {
  id: string;
  enrollment_id: string;
  thread_id: string | null;
  mailbox_id: string | null;
  gmail_message_id: string | null;
  rfc822_message_id: string | null;
  rendered_subject: string | null;
  rendered_body: string | null;
  rendered_body_text: string | null;
  sent_at: string;
}

interface AnswerRecord {
  id: string;
  thread_id: string;
  gmail_message_id: string | null;
  rfc822_message_id: string | null;
  body: string;
  sent_at: string;
}

type Thread = ThreadCandidate & { mailbox_id: string | null };

function toThreadEmail(
  message: GmailThreadFullMessage,
  threadId: string,
  ownAddresses: Set<string>,
): ThreadEmail {
  const from = message.headers.from ?? "";
  const fromEmail = parseAddress(from);
  const date = Date.parse(message.headers.date ?? "");

  return {
    id: message.id,
    thread_id: threadId,
    rfc822_message_id: message.headers["message-id"] ?? null,
    subject: message.headers.subject ?? "",
    text: inboundText(extractBodies(message.payload)),
    at: Number.isFinite(date) ? new Date(date).toISOString() : "",
    own:
      message.labelIds.some((label) => label.toUpperCase() === "SENT") ||
      (fromEmail !== null && ownAddresses.has(fromEmail)),
    machine: isNonHumanReplySender({ from }),
  };
}

/**
 * Reads threads from Gmail without changing anything in the mailbox or marking
 * anything read in the app. A thread that cannot be read is skipped and flagged.
 * As everywhere `getMailboxAccess` is used, a dead refresh token pauses its
 * mailbox.
 */
async function readThreads(
  threads: readonly Thread[],
): Promise<{ emails: ThreadEmail[]; failed: boolean }> {
  const emails: ThreadEmail[] = [];
  if (threads.length === 0) return { emails, failed: false };

  let failed = false;
  const note = (error: unknown) => {
    failed = true;
    // The error name only, never tokens or message content.
    console.error(
      "profile.readThread failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
  };

  let ownAddresses: Set<string>;
  try {
    ownAddresses = await getMailboxAddressSet();
  } catch (error) {
    note(error);
    return { emails, failed };
  }

  // One token refresh per mailbox, shared by its threads.
  const tokens = new Map<string, Promise<string>>();
  const tokenFor = (mailboxId: string) => {
    let token = tokens.get(mailboxId);
    if (token === undefined) {
      token = getMailboxAccess(mailboxId).then((access) => access.accessToken);
      tokens.set(mailboxId, token);
    }
    return token;
  };

  for (let index = 0; index < threads.length; index += THREAD_CONCURRENCY) {
    await Promise.all(
      threads.slice(index, index + THREAD_CONCURRENCY).map(async (thread) => {
        if (thread.mailbox_id === null) {
          failed = true;
          return;
        }
        try {
          const full = await getThread(
            await tokenFor(thread.mailbox_id),
            thread.thread_id,
          );
          for (const message of full.messages) {
            emails.push(toThreadEmail(message, thread.thread_id, ownAddresses));
          }
        } catch (error) {
          note(error);
        }
      }),
    );
  }

  return { emails, failed };
}

/** Every email exchanged with these contacts, through their enrollments. */
async function readStoredMail(
  contacts: readonly { id: string; full_name: string }[],
): Promise<{
  sent: SentEmail[];
  answers: SentAnswer[];
  threads: Thread[];
  replies: { contact_id: string; at: string }[];
}> {
  const names = new Map(contacts.map((row) => [row.id, row.full_name]));

  const enrollments = await selectInBatches<EnrollmentRecord>(
    [...names.keys()],
    "loadHistory.enrollments",
    (batch, from, to) =>
      supabaseAdmin()
        .from("enrollments")
        .select("id,lead_id,sequences(name,mailbox_id)")
        .in("lead_id", batch)
        .order("id")
        .range(from, to),
  );
  const byEnrollment = new Map(enrollments.map((row) => [row.id, row]));
  const enrollmentIds = [...byEnrollment.keys()];

  const [messages, replies] = await Promise.all([
    selectInBatches<MessageRecord>(
      enrollmentIds,
      "loadHistory.messages",
      (batch, from, to) =>
        supabaseAdmin()
          .from("messages")
          .select(
            "id,enrollment_id,thread_id,mailbox_id,gmail_message_id," +
              "rfc822_message_id,rendered_subject,rendered_body," +
              "rendered_body_text,sent_at",
          )
          .in("enrollment_id", batch)
          .eq("status", "sent")
          .order("id")
          .range(from, to),
    ),
    selectInBatches<{ enrollment_id: string; occurred_at: string }>(
      enrollmentIds,
      "loadHistory.replies",
      (batch, from, to) =>
        supabaseAdmin()
          .from("events")
          .select("enrollment_id,occurred_at")
          .in("enrollment_id", batch)
          .eq("type", "reply")
          .order("id")
          .range(from, to),
    ),
  ]);

  const answers = await selectInBatches<AnswerRecord>(
    [...new Set(messages.flatMap((row) => row.thread_id || []))],
    "loadHistory.answers",
    (batch, from, to) =>
      supabaseAdmin()
        .from("manual_replies")
        .select(
          "id,thread_id,gmail_message_id,rfc822_message_id,body,sent_at",
        )
        .in("thread_id", batch)
        .eq("status", "sent")
        .order("id")
        .range(from, to),
  );

  const sent: SentEmail[] = [];
  const threads = new Map<string, Thread>();
  const touch = (thread: Thread, at: string) => {
    if (Date.parse(at) > Date.parse(thread.last_at)) thread.last_at = at;
  };
  const enrollmentThreads = new Map<string, Thread>();

  for (const row of messages) {
    const enrollment = byEnrollment.get(row.enrollment_id);
    if (enrollment === undefined) continue;
    const sequence = embedded(enrollment.sequences);

    sent.push({
      id: row.id,
      contact_id: enrollment.lead_id,
      contact_name: names.get(enrollment.lead_id) ?? "",
      sequence_name: sequence?.name ?? null,
      thread_id: row.thread_id,
      gmail_message_id: row.gmail_message_id,
      rfc822_message_id: row.rfc822_message_id,
      subject: row.rendered_subject ?? "",
      text: row.rendered_body_text ?? emailHtmlToText(row.rendered_body ?? ""),
      at: row.sent_at,
    });

    if (!row.thread_id) continue;
    let thread = threads.get(row.thread_id);
    if (thread === undefined) {
      thread = {
        thread_id: row.thread_id,
        mailbox_id: row.mailbox_id ?? sequence?.mailbox_id ?? null,
        replied: false,
        last_at: row.sent_at,
      };
      threads.set(row.thread_id, thread);
    }
    touch(thread, row.sent_at);
    enrollmentThreads.set(row.enrollment_id, thread);
  }

  for (const reply of replies) {
    const thread = enrollmentThreads.get(reply.enrollment_id);
    if (thread === undefined) continue;
    thread.replied = true;
    touch(thread, reply.occurred_at);
  }
  for (const answer of answers) {
    const thread = threads.get(answer.thread_id);
    if (thread === undefined) continue;
    thread.replied = true;
    touch(thread, answer.sent_at);
  }

  return {
    sent,
    answers: answers.map(
      ({ body, sent_at, ...answer }): SentAnswer => ({
        ...answer,
        text: body,
        at: sent_at,
      }),
    ),
    threads: [...threads.values()],
    replies: replies.flatMap((reply) => {
      const lead = byEnrollment.get(reply.enrollment_id)?.lead_id;
      return lead ? [{ contact_id: lead, at: reply.occurred_at }] : [];
    }),
  };
}

/** Every email exchanged with these contacts, replies read from Gmail. */
async function loadHistory(
  contacts: readonly { id: string; full_name: string }[],
): Promise<{ history: ConversationEntry[]; history_partial: boolean }> {
  const stored = await readStoredMail(contacts);
  const selected = selectThreads(stored.threads, THREAD_LIMIT);
  const gmail = await readThreads(selected.read);

  return {
    history: mergeHistory(stored.sent, stored.answers, gmail.emails),
    history_partial: gmail.failed || selected.missed_replies,
  };
}

/**
 * What the database alone knows of each contact's mail, in one batched read:
 * no Gmail and no model, so a page can render with it.
 */
export async function readStoredHistories(
  contacts: readonly { id: string; full_name: string }[],
): Promise<
  Map<string, { history: ConversationEntry[]; replied_at: string[] }>
> {
  const stored = await readStoredMail(contacts);
  return new Map(
    contacts.flatMap(({ id }) => {
      const sent = stored.sent.filter((email) => email.contact_id === id);
      if (sent.length === 0) return [];
      return [
        [
          id,
          {
            history: withCachedSummaries(
              mergeHistory(sent, stored.answers, []),
            ),
            replied_at: stored.replies
              .filter((reply) => reply.contact_id === id)
              .map((reply) => reply.at),
          },
        ] as const,
      ];
    }),
  );
}

/** A person's popup data, or null when the lead does not exist. */
export async function getPersonProfile(
  leadId: string,
): Promise<PersonProfile | null> {
  const { data, error } = await supabaseAdmin()
    .from("leads")
    .select("full_name,bio_sources,bio_generated_at")
    .eq("id", leadId)
    .maybeSingle();

  if (error) throw new Error(`getPersonProfile failed: ${error.message}`);
  if (data === null) return null;

  const lead = data as unknown as {
    full_name: string;
    bio_sources: unknown;
    bio_generated_at: string | null;
  };

  const [lists, settings, history] = await Promise.all([
    readListNames("lead_list_members", "lead_id", leadId),
    getSettings(),
    loadHistory([{ id: leadId, full_name: lead.full_name }]),
  ]);

  return {
    list_ids: lists.map((list) => list.id),
    list_names: lists.map((list) => list.name),
    first_list_id: lists[0]?.id ?? null,
    bio_sources: httpSources(lead.bio_sources),
    bio_generated_at: lead.bio_generated_at,
    time_zone: settings.timezone,
    ...history,
    history: await summarizeHistory(history.history),
  };
}

/** Everyone naming a company, read once so many companies can share it. */
export async function readCompanyPeople(): Promise<
  Parameters<typeof companyContacts>[1]
> {
  const people = await selectAll<
    CompanyContact & {
      company: string;
      lead_list_members: { list_id: string }[];
    }
  >("readContacts", (from, to) =>
    supabaseAdmin()
      .from("leads")
      .select(
        "id,full_name,job_title,email,company,lead_list_members(list_id)",
      )
      .not("company", "is", null)
      .order("id")
      .range(from, to),
  );
  return people.map(({ lead_list_members, ...person }) => ({
    ...person,
    list_ids: lead_list_members.map((member) => member.list_id),
  }));
}

/** Current people whose free-text company matches the name. */
async function readContacts(companyName: string): Promise<CompanyContact[]> {
  return companyContacts(companyName, await readCompanyPeople());
}

/** A company's popup data, or null when the company does not exist. */
export async function getCompanyProfile(
  companyId: string,
): Promise<CompanyProfile | null> {
  const { data, error } = await supabaseAdmin()
    .from("companies")
    .select("name,bio_sources,bio_generated_at")
    .eq("id", companyId)
    .maybeSingle();

  if (error) throw new Error(`getCompanyProfile failed: ${error.message}`);
  if (data === null) return null;

  const company = data as unknown as {
    name: string;
    bio_sources: unknown;
    bio_generated_at: string | null;
  };

  const [contacts, lists, settings] = await Promise.all([
    readContacts(company.name),
    readListNames("company_list_members", "company_id", companyId),
    getSettings(),
  ]);

  return {
    contacts,
    list_ids: lists.map((list) => list.id),
    list_names: lists.map((list) => list.name),
    bio_sources: httpSources(company.bio_sources),
    bio_generated_at: company.bio_generated_at,
    time_zone: settings.timezone,
  };
}

/** The popup data of a company that people name but Companies does not hold. */
export async function getUnsavedCompanyProfile(
  name: string,
): Promise<CompanyProfile> {
  const [contacts, settings] = await Promise.all([
    readContacts(name),
    getSettings(),
  ]);

  return {
    contacts,
    list_ids: [],
    list_names: [],
    bio_sources: [],
    bio_generated_at: null,
    time_zone: settings.timezone,
  };
}
