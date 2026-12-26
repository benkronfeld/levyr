import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/gmail/client", () => ({
  getMessageMetadata: vi.fn(),
  listRecentMessageIds: vi.fn(),
}));

import { getMessageMetadata, listRecentMessageIds } from "@/lib/gmail/client";

import { findSentMessage, readSentMessageId } from "./sent";

const AROUND = new Date("2026-12-26T05:49:00Z");
const INPUT = { to: "jane@acme.com", subject: "Hi Zoë", around: AROUND };

function sent(headers: Record<string, string>, offsetSeconds = 2) {
  return {
    id: "g1",
    threadId: "t1",
    labelIds: ["SENT"],
    snippet: "",
    headers,
    internalDate: String(AROUND.getTime() + offsetSeconds * 1000),
  };
}

const HEADERS = { to: "Jane <jane@acme.com>", subject: "Hi Zoë", "message-id": "<real@mail.gmail.com>" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(listRecentMessageIds).mockResolvedValue([{ id: "g1", threadId: "t1" }]);
  vi.mocked(getMessageMetadata).mockResolvedValue(sent(HEADERS));
});

describe("readSentMessageId", () => {
  it("returns Gmail's own id", async () => {
    await expect(readSentMessageId("token", "g1")).resolves.toBe("<real@mail.gmail.com>");
  });

  it("returns null when the lookup fails", async () => {
    vi.mocked(getMessageMetadata).mockRejectedValue(new Error("down"));
    await expect(readSentMessageId("token", "g1")).resolves.toBeNull();
  });
});

describe("findSentMessage", () => {
  it("finds a send by recipient, subject and time", async () => {
    await expect(findSentMessage("token", INPUT)).resolves.toEqual({ id: "g1", threadId: "t1" });
    expect(listRecentMessageIds).toHaveBeenCalledWith(
      "token",
      `in:anywhere from:me -in:drafts to:jane@acme.com after:${AROUND.getTime() / 1000 - 60}`,
      10,
    );
  });

  it("reads an encoded subject", async () => {
    const subject = `=?UTF-8?B?${Buffer.from("Hi Zoë").toString("base64")}?=`;
    vi.mocked(getMessageMetadata).mockResolvedValue(sent({ ...HEADERS, subject }));
    await expect(findSentMessage("token", INPUT)).resolves.not.toBeNull();
  });

  it("finds a sent mail since moved to Trash, but never a draft", async () => {
    vi.mocked(getMessageMetadata).mockResolvedValue({ ...sent(HEADERS), labelIds: ["TRASH"] });
    await expect(findSentMessage("token", INPUT)).resolves.not.toBeNull();
    vi.mocked(getMessageMetadata).mockResolvedValue({ ...sent(HEADERS), labelIds: ["DRAFT"] });
    await expect(findSentMessage("token", INPUT)).resolves.toBeNull();
  });

  it.each([
    ["another subject", sent({ ...HEADERS, subject: "Other" })],
    ["another recipient", sent({ ...HEADERS, to: "john@acme.com" })],
    ["an earlier email", sent(HEADERS, -120)],
    ["a much later email", sent(HEADERS, 3600)],
  ])("ignores %s", async (_, message) => {
    vi.mocked(getMessageMetadata).mockResolvedValue(message);
    await expect(findSentMessage("token", INPUT)).resolves.toBeNull();
  });
});
