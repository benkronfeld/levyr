import { describe, expect, it } from "vitest";

import { companyContacts } from "./contacts";
import {
  inboundText,
  mergeHistory,
  selectThreads,
  type SentEmail,
  type ThreadEmail,
} from "./history";

const sent: SentEmail = {
  id: "m1",
  contact_id: "c1",
  contact_name: "Jordan Lee",
  sequence_name: "Intro",
  thread_id: "t1",
  gmail_message_id: "g1",
  rfc822_message_id: "<a@levyr>",
  subject: "Hello",
  text: "First note",
  at: "2026-12-01T10:00:00.000Z",
};

function email(patch: Partial<ThreadEmail>): ThreadEmail {
  return {
    id: "g9",
    thread_id: "t1",
    rfc822_message_id: "<z@acme>",
    subject: "Re: Hello",
    text: "Sounds good",
    at: "2026-12-02T10:00:00.000Z",
    own: false,
    machine: false,
    ...patch,
  };
}

const answer = {
  id: "r1",
  thread_id: "t1",
  gmail_message_id: "g3",
  rfc822_message_id: "<b@levyr>",
  text: "Thursday works",
  at: "2026-12-03T10:00:00.000Z",
};

describe("mergeHistory", () => {
  it("merges sends, answers, and inbound replies oldest first", () => {
    const history = mergeHistory([sent], [answer], [email({})]);

    expect(history.map((row) => [row.id, row.direction, row.kind])).toEqual([
      ["m1", "outbound", "sequence"],
      ["g9", "inbound", "reply"],
      ["r1", "outbound", "reply"],
    ]);
    expect(history[2]).toMatchObject({
      contact_id: "c1",
      contact_name: "Jordan Lee",
      sequence_name: "Intro",
      subject: "Re: Hello",
    });
  });

  it("never lists our own messages twice, nor bounce notices", () => {
    const history = mergeHistory(
      [sent],
      [answer],
      [
        email({ id: "g1" }),
        email({ id: "g3" }),
        // Same Message-ID under another Gmail id.
        email({ id: "g4", rfc822_message_id: "a@levyr" }),
        email({ id: "g5", own: true }),
        email({ id: "g6", machine: true }),
        email({ id: "g7", thread_id: "unknown" }),
      ],
    );

    expect(history.map((row) => row.id)).toEqual(["m1", "r1"]);
  });

  it("keeps an undated reply beside the email it answers", () => {
    const history = mergeHistory([sent], [], [email({ at: "" })]);
    expect(history[1]?.at).toBe(sent.at);
  });
});

describe("selectThreads", () => {
  const thread = (thread_id: string, replied: boolean, day: number) => ({
    thread_id,
    replied,
    last_at: `2026-12-0${day}T00:00:00.000Z`,
  });
  const threads = [
    thread("new", false, 3),
    thread("answered", true, 1),
    thread("old", false, 2),
  ];

  it("reads replied threads first, then the newest", () => {
    const result = selectThreads(threads, 2);
    expect(result.read.map((row) => row.thread_id)).toEqual(["answered", "new"]);
    expect(result.missed_replies).toBe(false);
  });

  it("flags a reply that did not fit", () => {
    expect(selectThreads(threads, 0).missed_replies).toBe(true);
  });
});

describe("inboundText", () => {
  it("trims quoted history from plain text", () => {
    expect(
      inboundText({ text: "Yes please.\n\n> Hello there", html: null }),
    ).toBe("Yes please.");
  });

  it("turns HTML into text without styles or the quote", () => {
    expect(
      inboundText({
        text: null,
        html:
          "<style>p{color:red}</style><p>Yes please.</p>" +
          '<div class="gmail_quote">Old mail</div>',
      }),
    ).toBe("Yes please.");
  });
});

describe("companyContacts", () => {
  const person = (
    id: string,
    full_name: string,
    company: string | null,
    list_ids: string[] = ["list"],
  ) => ({
    list_ids,
    id,
    full_name,
    company,
    job_title: null,
    email: null,
  });

  it("matches company text by normalized name, sorted by name", () => {
    const contacts = companyContacts("Acme, Inc.", [
      person("1", "Zed", "acme"),
      person("2", "Amy", "ACME LLC"),
      person("3", "Bo", "Acme Labs"),
      person("4", "Cy", null),
    ]);
    expect(contacts.map((row) => row.full_name)).toEqual(["Amy", "Zed"]);
    expect(contacts[0]).not.toHaveProperty("company");
    expect(contacts[0]).not.toHaveProperty("list_ids");
  });

  it("leaves out people who are in no list", () => {
    const contacts = companyContacts("Acme", [
      person("1", "Kept", "Acme"),
      person("2", "Removed", "Acme", []),
    ]);
    expect(contacts.map((row) => row.full_name)).toEqual(["Kept"]);
  });
});
