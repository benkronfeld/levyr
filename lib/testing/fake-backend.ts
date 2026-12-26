/**
 * Test-only fakes for the M17 fault-injection tests: an in-memory Supabase
 * (the query-builder subset the engine uses) and an in-memory Gmail account.
 * The real repositories and engine run on top of them.
 */
import { vi } from "vitest";

import type { ClaimedMessage } from "@/lib/engine/types";

type Row = Record<string, unknown>;
type DbError = { code?: string; message: string };
type Result = { data: unknown; error: DbError | null; count?: number };

export const tables: Record<string, Row[]> = {};
/** Return an error to make the next matching write fail. */
export const faults: {
  write?: (table: string, patch: Row) => DbError | null;
} = {};

let nextId = 0;
const newId = (prefix: string) => `${prefix}-${++nextId}`;

const rowsOf = (table: string): Row[] => (tables[table] ??= []);

const INSERT_DEFAULTS: Record<string, () => Row> = {
  messages: () => ({
    status: "scheduled",
    attempts: 0,
    reconcile_attempts: 0,
    after_send_pending: false,
    next_attempt_at: null,
    rfc822_message_id: null,
    gmail_message_id: null,
    thread_id: null,
    rendered_subject: null,
    rendered_body: null,
    rendered_body_text: null,
    claimed_at: null,
    sent_at: null,
    error: null,
    last_reconcile_at: null,
    tracking_token: newId("token"),
  }),
};

const UNIQUE: Record<string, string> = { events: "source_message_id" };

class Query implements PromiseLike<Result> {
  private filters: ((row: Row) => boolean)[] = [];
  private orders: { column: string; ascending: boolean; nullsFirst: boolean }[] = [];
  private max: number | null = null;
  private from = 0;
  private op: "select" | "update" | "insert" | "upsert" | "delete" = "select";
  private payload: Row = {};
  private conflict: string[] = [];
  private columns = "";
  private one: "maybe" | "single" | null = null;
  private head = false;

  constructor(private table: string) {}

  select(columns = "*", options?: { head?: boolean }) {
    this.columns = columns;
    this.head = options?.head ?? false;
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.payload = patch;
    return this;
  }
  insert(row: Row) {
    this.op = "insert";
    this.payload = row;
    return this;
  }
  upsert(row: Row, options: { onConflict: string }) {
    this.op = "upsert";
    this.payload = row;
    this.conflict = options.onConflict.split(",");
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  private where(test: (row: Row) => boolean) {
    this.filters.push(test);
    return this;
  }
  eq(column: string, value: unknown) {
    return this.where((row) => row[column] === value);
  }
  neq(column: string, value: unknown) {
    return this.where((row) => row[column] !== value);
  }
  is(column: string, value: unknown) {
    return this.where((row) => (row[column] ?? null) === value);
  }
  not(column: string, _operator: string, value: unknown) {
    return this.where((row) => (row[column] ?? null) !== value);
  }
  in(column: string, values: unknown[]) {
    return this.where((row) => values.includes(row[column]));
  }
  lt(column: string, value: string) {
    return this.where((row) => row[column] != null && (row[column] as string) < value);
  }
  lte(column: string, value: string) {
    return this.where((row) => row[column] != null && (row[column] as string) <= value);
  }
  gt(column: string, value: number) {
    return this.where((row) => (row[column] as number) > value);
  }
  gte(column: string, value: string) {
    return this.where((row) => row[column] != null && (row[column] as string) >= value);
  }
  order(column: string, options: { ascending?: boolean; nullsFirst?: boolean } = {}) {
    this.orders.push({
      column,
      ascending: options.ascending ?? true,
      nullsFirst: options.nullsFirst ?? false,
    });
    return this;
  }
  limit(count: number) {
    this.max = count;
    return this;
  }
  range(from: number, to: number) {
    this.from = from;
    this.max = to - from + 1;
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }
  single() {
    this.one = "single";
    return this;
  }

  private embed(row: Row): Row {
    if (!this.columns.includes("enrollments!inner")) return { ...row };
    const enrollment = rowsOf("enrollments").find((e) => e.id === row.enrollment_id);
    const lead = rowsOf("leads").find((l) => l.id === enrollment?.lead_id);
    return { ...row, enrollments: enrollment ? { ...enrollment, leads: lead ?? null } : null };
  }

  private run(): Result {
    const rows = rowsOf(this.table);
    const matching = () => rows.filter((row) => this.filters.every((test) => test(row)));
    let result: Row[];

    if (this.op !== "select") {
      const failure = faults.write?.(this.table, this.payload);
      if (failure) return { data: null, error: failure };
    }

    if (this.op === "insert" || this.op === "upsert") {
      const unique = UNIQUE[this.table];
      if (unique && rows.some((row) => row[unique] === this.payload[unique])) {
        return { data: null, error: { code: "23505", message: "duplicate key" } };
      }
      if (
        this.op === "upsert" &&
        rows.some((row) => this.conflict.every((key) => row[key] === this.payload[key]))
      ) {
        result = [];
      } else {
        const row = {
          id: newId(this.table),
          ...INSERT_DEFAULTS[this.table]?.(),
          ...this.payload,
        };
        rows.push(row);
        result = [row];
      }
    } else if (this.op === "update") {
      result = matching();
      for (const row of result) Object.assign(row, this.payload);
    } else if (this.op === "delete") {
      result = matching();
      tables[this.table] = rows.filter((row) => !result.includes(row));
    } else {
      result = matching();
      for (const { column, ascending, nullsFirst } of [...this.orders].reverse()) {
        result.sort((a, b) => {
          const x = (a[column] ?? null) as string | number | null;
          const y = (b[column] ?? null) as string | number | null;
          if (x === y) return 0;
          if (x === null) return nullsFirst ? -1 : 1;
          if (y === null) return nullsFirst ? 1 : -1;
          return (x < y ? -1 : 1) * (ascending ? 1 : -1);
        });
      }
    }

    const count = result.length;
    result = result.slice(this.from, this.max === null ? undefined : this.from + this.max);
    const data = result.map((row) => this.embed(row));
    if (this.head) return { data: null, error: null, count };
    return { data: this.one ? (data[0] ?? null) : data, error: null, count };
  }

  then<A = Result, B = never>(
    resolve?: ((value: Result) => A | PromiseLike<A>) | null,
    reject?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve()
      .then(() => this.run())
      .then(resolve, reject);
  }
}

export const client = {
  from: (table: string) => new Query(table),
  rpc: async (name: string, args: Row = {}): Promise<Result> => {
    if (name !== "record_reconcile_attempt") {
      return { data: null, error: { message: `unexpected rpc ${name}` } };
    }
    const row = rowsOf("messages").find((m) => m.id === args.p_message_id);
    if (!row) return { data: null, error: null };
    row.reconcile_attempts = (row.reconcile_attempts as number) + (args.p_count ? 1 : 0);
    row.last_reconcile_at = new Date().toISOString();
    return { data: row.reconcile_attempts, error: null };
  },
};

// ---------------------------------------------------------------------------
// Gmail
// ---------------------------------------------------------------------------

export interface FakeMail {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  headers: Record<string, string>;
  internalDate: string;
}

export const mail = new Map<string, FakeMail>();

export function addMail(input: Partial<FakeMail> & { headers: Record<string, string> }): FakeMail {
  const message: FakeMail = {
    id: newId("gmail"),
    threadId: newId("thread"),
    labelIds: ["INBOX"],
    snippet: "",
    internalDate: String(Date.now()),
    ...input,
  };
  mail.set(message.id, message);
  return message;
}

/** What Gmail does when it accepts a send: files it in Sent under its own id. */
export function accept(raw: string, threadId?: string): { id: string; threadId: string } {
  const head = Buffer.from(raw, "base64url").toString("utf8").split(/\r?\n\r?\n/)[0] ?? "";
  const headers: Record<string, string> = {};
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon > 0) headers[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim();
  }
  headers["message-id"] = `<${newId("real")}@mail.gmail.com>`;
  const sent = addMail({ headers, labelIds: ["SENT"], ...(threadId ? { threadId } : {}) });
  return { id: sent.id, threadId: sent.threadId };
}

export const sentMail = () => [...mail.values()].filter((m) => m.labelIds.includes("SENT"));

export const gmail = {
  sendMessage: vi.fn(),
  findMessageByRfc822Id: vi.fn(),
  listRecentMessageIds: vi.fn(),
  listRecentMessageRefs: vi.fn(),
  listHistory: vi.fn(),
  getMessageMetadata: vi.fn(),
  getThreadMetadata: vi.fn(),
  getThread: vi.fn(),
  getProfile: vi.fn(),
  getSenderName: vi.fn(),
};

export function reset(): void {
  for (const key of Object.keys(tables)) delete tables[key];
  delete faults.write;
  mail.clear();
  vi.resetAllMocks();

  gmail.sendMessage.mockImplementation(
    async (_token: string, raw: string, options: { threadId?: string } = {}) =>
      accept(raw, options.threadId),
  );
  // Gmail replaced our Message-ID, so this search finds nothing.
  gmail.findMessageByRfc822Id.mockResolvedValue(null);
  gmail.listRecentMessageIds.mockImplementation(async () =>
    sentMail().map(({ id, threadId }) => ({ id, threadId })),
  );
  gmail.getMessageMetadata.mockImplementation(async (_token: string, id: string) => {
    const found = mail.get(id);
    if (!found) throw new Error("missing message");
    return found;
  });
  gmail.getThreadMetadata.mockImplementation(async (_token: string, threadId: string) => ({
    id: threadId,
    historyId: null,
    messages: [...mail.values()].filter((m) => m.threadId === threadId),
  }));
  gmail.getThread.mockResolvedValue({ messages: [] });
  gmail.getSenderName.mockResolvedValue("Ben");
}

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------

/** One mailbox, one active two-step sequence, one lead, one claimed intro. */
export function seedClaimedIntro(): ClaimedMessage {
  const now = new Date().toISOString();
  tables.settings = [{ id: 1, timezone: "America/New_York" }];
  tables.mailboxes = [
    { id: "mb", address: "ben@sender.test", status: "active", history_id: "100", signature: null },
  ];
  tables.sequences = [
    { id: "seq", status: "active", paused_at: null, mailbox_id: "mb", timezone: "America/New_York",
      window_days: [1, 2, 3, 4, 5], window_start: "09:00:00", window_end: "17:00:00" },
  ];
  tables.sequence_steps = [
    { id: "step-0", sequence_id: "seq", position: 0, template_id: null,
      subject_override: "Hello there", body_override: "<p>Hi</p>", days_after_previous: 0 },
    { id: "step-1", sequence_id: "seq", position: 1, template_id: null,
      subject_override: null, body_override: "<p>Following up</p>", days_after_previous: 3 },
  ];
  tables.leads = [
    { id: "lead", full_name: "Jane Doe", email: "jane@acme.test", company: "Acme", job_title: "CTO" },
  ];
  tables.enrollments = [
    { id: "enr", sequence_id: "seq", lead_id: "lead", status: "active", current_step: 0, created_at: now },
  ];
  tables.messages = [
    { ...INSERT_DEFAULTS.messages!(), id: "msg", enrollment_id: "enr", step_id: "step-0",
      mailbox_id: "mb", to_email: "jane@acme.test", scheduled_at: now, status: "sending",
      attempts: 1, claimed_at: now, rfc822_message_id: "<ours@sender.test>", tracking_token: "tok" },
  ];
  return claimed("msg");
}

/** The claim context the RPC would return for a seeded row. */
export function claimed(messageId: string): ClaimedMessage {
  const row = rowsOf("messages").find((m) => m.id === messageId)!;
  const step = rowsOf("sequence_steps").find((s) => s.id === row.step_id)!;
  return {
    messageId,
    enrollmentId: "enr",
    sequenceId: "seq",
    stepId: step.id as string,
    stepPosition: step.position as number,
    daysAfterPrevious: step.days_after_previous as number,
    mailboxId: "mb",
    mailboxAddress: "ben@sender.test",
    leadEmail: "jane@acme.test",
    leadFullName: "Jane Doe",
    leadCompany: "Acme",
    leadJobTitle: "CTO",
    templateSubject: null,
    templateBody: null,
    subjectOverride: step.subject_override as string | null,
    bodyOverride: step.body_override as string | null,
    sequenceTimezone: "America/New_York",
    windowDays: [1, 2, 3, 4, 5],
    windowStart: "09:00:00",
    windowEnd: "17:00:00",
    trackingToken: row.tracking_token as string,
    rfc822MessageId: row.rfc822_message_id as string,
    attempts: row.attempts as number,
    claimedAt: row.claimed_at as string,
  };
}

export const message = (id = "msg") => rowsOf("messages").find((m) => m.id === id)!;
export const enrollment = () => rowsOf("enrollments")[0]!;
export const followUps = () => rowsOf("messages").filter((m) => m.step_id === "step-1");
