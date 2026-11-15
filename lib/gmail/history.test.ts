import { describe, expect, it } from "vitest";

import { GmailApiError } from "./errors";
import { dedupeAddedMessages, isExpiredHistoryError } from "./history";
import type { GmailMessageRef, HistoryListPage } from "./types";

describe("isExpiredHistoryError", () => {
  it("is true for a 404 notFound response", () => {
    const error = new GmailApiError("Gmail API error 404: Requested entity was not found.", {
      status: 404,
      reason: "notFound",
    });

    expect(isExpiredHistoryError(error)).toBe(true);
  });

  it("is true for a plain 404", () => {
    expect(
      isExpiredHistoryError(new GmailApiError("not found", { status: 404 })),
    ).toBe(true);
  });

  it("is true for invalidArgument mentioning startHistoryId", () => {
    const error = new GmailApiError(
      "Gmail API error 400: Invalid startHistoryId value",
      { status: 400, reason: "invalidArgument" },
    );

    expect(isExpiredHistoryError(error)).toBe(true);
  });

  it("is true when the reason mentions an expired startHistoryId", () => {
    const error = new GmailApiError("history expired", {
      status: 400,
      reason: "startHistoryId is too old",
    });

    expect(isExpiredHistoryError(error)).toBe(true);
  });

  it("is false for a 400 unrelated to history", () => {
    expect(
      isExpiredHistoryError(
        new GmailApiError("bad request", { status: 400, reason: "invalidArgument" }),
      ),
    ).toBe(false);
  });

  it("is false for a 400 notFound without startHistoryId context", () => {
    expect(
      isExpiredHistoryError(
        new GmailApiError("missing", { status: 400, reason: "notFound" }),
      ),
    ).toBe(false);
  });

  it("is false for 5xx and 429 responses", () => {
    expect(
      isExpiredHistoryError(
        new GmailApiError("server error", { status: 500, reason: "notFound" }),
      ),
    ).toBe(false);
    expect(
      isExpiredHistoryError(
        new GmailApiError("rate limited", { status: 429, retryable: true }),
      ),
    ).toBe(false);
  });

  it("is false for non-GmailApiError values", () => {
    expect(isExpiredHistoryError(new Error("Requested entity was not found."))).toBe(
      false,
    );
    expect(isExpiredHistoryError(null)).toBe(false);
    expect(isExpiredHistoryError("404 notFound")).toBe(false);
  });
});

describe("dedupeAddedMessages", () => {
  it("flattens pages and keeps the first occurrence of each id", () => {
    const first: GmailMessageRef = { id: "a", threadId: "t1" };
    const second: GmailMessageRef = { id: "b", threadId: "t2" };
    const duplicateOfSecond: GmailMessageRef = { id: "b", threadId: "t2" };
    const third: GmailMessageRef = { id: "c", threadId: "t3" };

    const pages: HistoryListPage[] = [
      { historyId: "100", messages: [first, second] },
      { historyId: "101", messages: [duplicateOfSecond, third] },
      { messages: [] },
    ];

    const result = dedupeAddedMessages(pages);

    expect(result.map((message) => message.id)).toEqual(["a", "b", "c"]);
    expect(result[0]).toBe(first);
    expect(result[1]).toBe(second);
    expect(result[2]).toBe(third);
  });

  it("returns an empty list for no pages", () => {
    expect(dedupeAddedMessages([])).toEqual([]);
  });
});
