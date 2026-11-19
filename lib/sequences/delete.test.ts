import { describe, expect, it } from "vitest";

import { deleteSequenceDescription } from "./delete";

describe("deleteSequenceDescription", () => {
  it("describes a draft as deleting the draft and its steps", () => {
    expect(deleteSequenceDescription("draft")).toContain("draft and its steps");
  });

  it("says an active sequence is paused and its remaining emails cancelled", () => {
    const copy = deleteSequenceDescription("active");
    expect(copy).toContain("pauses the sequence");
    expect(copy).toContain("cancels its remaining emails");
    expect(copy).toContain("message history");
  });

  it("describes a finished sequence as deleting it and its history", () => {
    expect(deleteSequenceDescription("completed")).toContain(
      "message history",
    );
  });
});
