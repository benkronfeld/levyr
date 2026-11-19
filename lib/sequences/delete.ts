/**
 * Confirmation copy for deleting a sequence. Client-safe: shared by the
 * all-sequences table and the detail page.
 */

import type { SequenceStatus } from "./types";

/** The consequence line shown in a sequence's delete confirmation. */
export function deleteSequenceDescription(status: SequenceStatus): string {
  if (status === "draft") {
    return "This permanently deletes the draft and its steps. This cannot be undone.";
  }
  if (status === "active") {
    return "This pauses the sequence, cancels its remaining emails, and permanently deletes it with its enrollments and message history. This cannot be undone.";
  }
  return "This permanently deletes the sequence and its message history. This cannot be undone.";
}
