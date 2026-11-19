import { describe, expect, it } from "vitest";

import {
  BAD_REQUEST_CODES,
  DataError,
  isForeignKeyViolation,
  isLeadDeleteBlocked,
  isUniqueViolation,
  statusForDataError,
  type DataErrorCode,
} from "./pg-errors";

describe("postgres error detection", () => {
  it("detects unique violations (23505)", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
    expect(isUniqueViolation({ code: "23503" })).toBe(false);
    expect(isUniqueViolation({ message: "no code" })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation("23505")).toBe(false);
  });

  it("detects foreign key violations (23503)", () => {
    expect(isForeignKeyViolation({ code: "23503" })).toBe(true);
    expect(isForeignKeyViolation({ code: "23505" })).toBe(false);
    expect(isForeignKeyViolation(undefined)).toBe(false);
    expect(isForeignKeyViolation({ code: 23503 })).toBe(false);
  });

  it("detects the lead delete guard's refusal", () => {
    expect(
      isLeadDeleteBlocked({ code: "P0001", message: "lead_in_enrollments" }),
    ).toBe(true);
    expect(
      isLeadDeleteBlocked({ code: "P0001", message: "other failure" }),
    ).toBe(false);
    expect(isLeadDeleteBlocked({ code: "23503", message: "lead_in_enrollments" }))
      .toBe(false);
    expect(isLeadDeleteBlocked({ code: "P0001", message: 42 })).toBe(false);
    expect(isLeadDeleteBlocked(null)).toBe(false);
  });
});

describe("DataError", () => {
  it("carries the product error code and name", () => {
    const error = new DataError("duplicate_email");
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(DataError);
    expect(error.name).toBe("DataError");
    expect(error.code).toBe("duplicate_email");
    expect(error.message).toBe("duplicate_email");
  });

  it("accepts a custom message", () => {
    const error = new DataError("list_not_found", "That list is gone.");
    expect(error.message).toBe("That list is gone.");
  });
});

describe("statusForDataError", () => {
  const conflicts: DataErrorCode[] = [
    "duplicate_email",
    "lead_in_enrollments",
    "invalid_list",
    "invalid_folder",
    "template_in_use",
    "sequence_not_draft",
    "sequence_not_active",
    "sequence_send_in_flight",
    "recipient_suppressed",
    "reply_unknown",
  ];
  const missing: DataErrorCode[] = [
    "list_not_found",
    "folder_not_found",
    "lead_not_found",
    "company_not_found",
    "tag_not_found",
    "member_not_found",
    "template_not_found",
    "suppression_not_found",
    "mailbox_not_found",
    "sequence_not_found",
    "thread_not_found",
  ];
  const badRequests: DataErrorCode[] = [
    "sequence_no_mailbox",
    "sequence_no_steps",
    "invalid_steps",
    "invalid_audience",
    "no_eligible_leads",
    "mailbox_not_active",
  ];

  it("maps conflicts to 409", () => {
    for (const code of conflicts) expect(statusForDataError(code)).toBe(409);
  });

  it("maps missing rows to 404", () => {
    for (const code of missing) expect(statusForDataError(code)).toBe(404);
  });

  it("maps invalid sequence requests to 400", () => {
    for (const code of badRequests) {
      expect(BAD_REQUEST_CODES.has(code)).toBe(true);
      expect(statusForDataError(code)).toBe(400);
    }
  });

  it("maps Gmail/reply failures to 502", () => {
    expect(statusForDataError("reply_send_failed")).toBe(502);
    expect(statusForDataError("thread_open_failed")).toBe(502);
  });

  it("maps unknown failures to 500", () => {
    expect(statusForDataError("unknown")).toBe(500);
  });
});
