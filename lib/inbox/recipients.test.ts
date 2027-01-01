import { describe, expect, it } from "vitest";

import { buildReplyOptions, parseAddressList } from "./recipients";
import type { ReplyThreadMessage } from "./reply";

const ME = "ben@mine.com";

function message(
  overrides: Partial<ReplyThreadMessage> = {},
): ReplyThreadMessage {
  return {
    id: "m1",
    from: "Jordan <jordan@acme.com>",
    to: ME,
    messageId: "<m1@acme.com>",
    inReplyTo: null,
    references: null,
    isOwn: false,
    ...overrides,
  };
}

const emails = (list: { email: string }[] | undefined) =>
  list?.map((entry) => entry.email);

function options(messages: ReplyThreadMessage[]) {
  return buildReplyOptions({ messages, ownAddresses: [ME], fallbackTo: null });
}

describe("parseAddressList", () => {
  it("keeps commas and addresses inside quoted names together", () => {
    expect(
      parseAddressList(
        '"Lee, Jordan <fake@evil.com>" <Jordan@Acme.com>, anna@acme.com (Anna, EA)',
      ),
    ).toEqual([
      { name: "Lee, Jordan <fake@evil.com>", email: "jordan@acme.com" },
      { name: null, email: "anna@acme.com" },
    ]);
  });

  it("reads groups and drops anything that is not an address", () => {
    expect(
      emails(parseAddressList("Team: a@x.com, b@x.com;, nobody, <>")),
    ).toEqual(["a@x.com", "b@x.com"]);
    expect(parseAddressList("undisclosed-recipients:;")).toEqual([]);
  });
});

describe("buildReplyOptions", () => {
  it("offers one participant for a two-person thread", () => {
    const result = options([message()]);
    expect(emails(result?.participants)).toEqual(["jordan@acme.com"]);
    expect(result?.replyAll).toEqual(result?.reply);
  });

  it("replies to the assistant who wrote last and copies the rest", () => {
    const result = options([
      message({ cc: "Anna <anna@acme.com>" }),
      message({
        id: "m2",
        from: "Anna <anna@acme.com>",
        to: `${ME}, jordan@acme.com`,
        cc: "ANNA@acme.com, noreply@acme.com",
      }),
    ]);
    expect(emails(result?.reply.to)).toEqual(["anna@acme.com"]);
    expect(emails(result?.replyAll.to)).toEqual([
      "anna@acme.com",
      "jordan@acme.com",
    ]);
    expect(result?.replyAll.cc).toEqual([]);
    expect(emails(result?.participants)).toEqual([
      "anna@acme.com",
      "jordan@acme.com",
    ]);
  });

  it("keeps members the latest message left out, once each", () => {
    const result = options([
      message({ to: `${ME}, sam@acme.com`, cc: "lee@acme.com" }),
      message({
        id: "m2",
        from: ME,
        to: "jordan@acme.com",
        cc: "kim@acme.com",
        isOwn: true,
      }),
      message({ id: "m3", cc: "Pat@acme.com, pat@acme.com" }),
    ]);
    expect(emails(result?.replyAll.to)).toEqual(["jordan@acme.com"]);
    expect(emails(result?.replyAll.cc)).toEqual([
      "pat@acme.com",
      "sam@acme.com",
      "lee@acme.com",
      "kim@acme.com",
    ]);
  });

  it("excludes a send-as alias seen on our own message", () => {
    const result = options([
      message({ from: "alias@mine.com", to: "jordan@acme.com", isOwn: true }),
      message({ to: "alias@mine.com" }),
    ]);
    expect(emails(result?.participants)).toEqual(["jordan@acme.com"]);
  });

  it("uses Reply-To in place of From", () => {
    const result = options([message({ replyTo: "desk@acme.com" })]);
    expect(emails(result?.reply.to)).toEqual(["desk@acme.com"]);
    expect(emails(result?.participants)).toEqual(["desk@acme.com"]);
  });
});

describe("buildReplyOptions with Reply-To", () => {
  it("keeps the sender when an earlier message redirected replies", () => {
    const result = options([
      message({ replyTo: "desk@acme.com" }),
      message({ id: "m2" }),
    ]);
    expect(emails(result?.replyAll.to)).toContain("jordan@acme.com");
  });

  it("keeps the sender when their Reply-To is a no-reply address", () => {
    const result = options([message({ replyTo: "noreply@acme.com" })]);
    expect(emails(result?.replyAll.to)).toEqual(["jordan@acme.com"]);
  });
});
