import { describe, expect, it } from "vitest";

import { friendlyApiErrorPayload } from "./error-copy";

describe("friendlyApiErrorPayload", () => {
  it("prefers a server-provided message", () => {
    expect(
      friendlyApiErrorPayload({
        error: "duplicate_email",
        message: "A lead with this email already exists.",
      }),
    ).toBe("A lead with this email already exists.");
  });

  it("uses the first field error when there is no message", () => {
    expect(
      friendlyApiErrorPayload({
        error: "invalid_request",
        field_errors: { name: "Enter a name.", folder_id: "Bad folder." },
      }),
    ).toBe("Enter a name.");
  });

  it("maps known codes to human copy", () => {
    expect(friendlyApiErrorPayload({ error: "list_not_found" })).toBe(
      "That list no longer exists.",
    );
    expect(friendlyApiErrorPayload({ error: "invalid_folder" })).toBe(
      "That folder is no longer available.",
    );
    expect(friendlyApiErrorPayload({ error: "lead_in_enrollments" })).toBe(
      "This lead belongs to an enrollment and cannot be deleted.",
    );
    expect(friendlyApiErrorPayload({ error: "template_not_found" })).toBe(
      "That template no longer exists.",
    );
    expect(friendlyApiErrorPayload({ error: "template_in_use" })).toBe(
      "This template is used by a sequence step and cannot be deleted.",
    );
  });

  it("never shows a raw unknown code", () => {
    expect(friendlyApiErrorPayload({ error: "some_new_code" })).toBe(
      "Something went wrong. Try again.",
    );
  });

  it("falls back for malformed payloads", () => {
    expect(friendlyApiErrorPayload(null)).toBe("Something went wrong. Try again.");
    expect(friendlyApiErrorPayload("nope")).toBe("Something went wrong. Try again.");
    expect(friendlyApiErrorPayload({})).toBe("Something went wrong. Try again.");
  });

  it("honors a caller fallback", () => {
    expect(friendlyApiErrorPayload(null, "Delete failed.")).toBe("Delete failed.");
  });
});
