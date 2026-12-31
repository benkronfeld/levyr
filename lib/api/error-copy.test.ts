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

  it("tells the assistant's failures apart", () => {
    const copy = [
      "chat_unavailable",
      "chat_unreachable",
      "chat_not_configured",
      "chat_key_rejected",
    ].map((error) => friendlyApiErrorPayload({ error }));
    for (const text of copy) {
      expect(text).toContain("AI connection failed.");
      expect(text).not.toMatch(/deepseek/i);
    }
    expect(copy[1]).toContain("Check your network");
  });

  it("maps known codes to human copy", () => {
    expect(friendlyApiErrorPayload({ error: "list_not_found" })).toBe(
      "That list no longer exists.",
    );
    expect(friendlyApiErrorPayload({ error: "invalid_folder" })).toBe(
      "That folder is no longer available.",
    );
    expect(friendlyApiErrorPayload({ error: "lead_in_enrollments" })).toBe(
      "This lead has already been emailed in a signal that is still running and cannot be deleted.",
    );
    expect(friendlyApiErrorPayload({ error: "template_not_found" })).toBe(
      "That template no longer exists.",
    );
    expect(friendlyApiErrorPayload({ error: "template_in_use" })).toBe(
      "This template is used by a signal step and cannot be deleted.",
    );
  });

  it("maps sequence codes to human copy", () => {
    expect(friendlyApiErrorPayload({ error: "sequence_not_found" })).toBe(
      "That signal no longer exists.",
    );
    expect(friendlyApiErrorPayload({ error: "sequence_not_draft" })).toBe(
      "This signal has launched and can no longer be edited. Pause or resume it instead.",
    );
    expect(friendlyApiErrorPayload({ error: "sequence_not_active" })).toBe(
      "This signal is not active.",
    );
    expect(friendlyApiErrorPayload({ error: "sequence_no_mailbox" })).toBe(
      "Choose a sending mailbox before launching.",
    );
    expect(friendlyApiErrorPayload({ error: "sequence_no_steps" })).toBe(
      "Add at least one email step before launching.",
    );
    expect(friendlyApiErrorPayload({ error: "invalid_steps" })).toBe(
      "Check the email steps and try again.",
    );
    expect(friendlyApiErrorPayload({ error: "invalid_audience" })).toBe(
      "Choose at least one lead to enroll.",
    );
    expect(friendlyApiErrorPayload({ error: "no_eligible_leads" })).toBe(
      "None of the selected leads can be enrolled right now.",
    );
    expect(friendlyApiErrorPayload({ error: "mailbox_not_active" })).toBe(
      "That mailbox is paused or disconnected.",
    );
  });

  it("maps inbox reply codes to human copy", () => {
    expect(friendlyApiErrorPayload({ error: "reply_unknown" })).toBe(
      "We couldn't confirm whether this reply was sent. Press Send again to re-check; use Start over only if you have confirmed it was not sent.",
    );
    expect(friendlyApiErrorPayload({ error: "reply_send_failed" })).toBe(
      "The reply could not be sent. Your draft is still here.",
    );
    expect(friendlyApiErrorPayload({ error: "thread_not_found" })).toBe(
      "That conversation is no longer available.",
    );
    expect(friendlyApiErrorPayload({ error: "thread_open_failed" })).toBe(
      "The conversation could not be loaded. Try again.",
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
