import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/spike/access", () => ({ getMailboxAccess: vi.fn() }));
vi.mock("@/lib/gmail/client", () => ({
  findMessageByRfc822Id: vi.fn(),
  getMessageMetadata: vi.fn(),
  getThreadMetadata: vi.fn(),
  listRecentMessageRefs: vi.fn(),
}));

import {
  getMessageMetadata,
  getThreadMetadata,
  listRecentMessageRefs,
} from "@/lib/gmail/client";
import { getMailboxAccess } from "@/lib/spike/access";

import { inspectGmail, type GmailSearch } from "./gmail";

const INPUT: GmailSearch = {
  mailboxIds: ["box"],
  addresses: ["jane@acme.com"],
  since: new Date("2026-12-01T00:00:00Z"),
  knownGmailIds: new Set(["known"]),
  threads: [],
  rfc822MessageId: null,
};

const meta = (headers: Record<string, string>, labelIds: string[] = []) => ({
  id: "g1",
  threadId: "t1",
  labelIds,
  snippet: "",
  headers,
  internalDate: "1790000000000",
});

function results(match: (query: string) => boolean, id = "g1") {
  vi.mocked(listRecentMessageRefs).mockImplementation(async (_, query) => ({
    messages: match(query) ? [{ id, threadId: "t1" }] : [],
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getMailboxAccess).mockResolvedValue({
    accessToken: "token",
    mailbox: { address: "me@example.com" },
  } as never);
  results(() => false);
});

describe("inspectGmail", () => {
  it("is clean when nothing is found", async () => {
    await expect(inspectGmail(INPUT)).resolves.toEqual({ unrecorded: [], heard: null });
  });

  it("reports an unrecorded send and skips a known one", async () => {
    results((q) => q.includes("from:me"));
    vi.mocked(getMessageMetadata).mockResolvedValue(meta({ subject: "Hello" }, ["SENT"]));
    await expect(inspectGmail(INPUT)).resolves.toMatchObject({ unrecorded: [{ id: "g1", subject: "Hello" }] });

    results((q) => q.includes("from:me"), "known");
    await expect(inspectGmail(INPUT)).resolves.toMatchObject({ unrecorded: [] });
  });

  it.each([
    ["a fresh email from the lead", { from: "jane@acme.com", subject: "Question" }, "reply"],
    ["an automatic reply", { from: "jane@acme.com", "auto-submitted": "auto-replied" }, null],
  ])("treats %s correctly", async (_, headers, heard) => {
    results((q) => q.includes("from:jane@acme.com"));
    vi.mocked(getMessageMetadata).mockResolvedValue(meta(headers as Record<string, string>));
    await expect(inspectGmail(INPUT)).resolves.toMatchObject({ heard });
  });

  it("finds a bounce notice naming the address", async () => {
    results((q) => q.includes("mailer-daemon"));
    await expect(inspectGmail(INPUT)).resolves.toMatchObject({ heard: "bounce" });
  });

  it("finds a reply in a thread", async () => {
    vi.mocked(getThreadMetadata).mockResolvedValue({
      messages: [meta({ from: "other@acme.com", "in-reply-to": "<a@b>" })],
    } as never);
    await expect(
      inspectGmail({ ...INPUT, threads: [{ mailboxId: "box", threadId: "t1" }] }),
    ).resolves.toMatchObject({ heard: "reply" });
  });

  it("throws rather than judge a truncated search", async () => {
    vi.mocked(listRecentMessageRefs).mockResolvedValue({ messages: [], nextPageToken: "more" });
    await expect(inspectGmail(INPUT)).rejects.toThrow("gmail_search_truncated");
  });

  it("throws when Gmail cannot be read", async () => {
    vi.mocked(listRecentMessageRefs).mockRejectedValue(new Error("503"));
    await expect(inspectGmail(INPUT)).rejects.toThrow("503");
  });
});
