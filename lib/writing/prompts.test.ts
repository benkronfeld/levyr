import { describe, expect, it } from "vitest";

import {
  WRITING_CHECK_INSTRUCTIONS,
  buildWritingCheckPrompt,
  writingCheckInstructions,
} from "./prompts";

describe("writingCheckInstructions", () => {
  it("states the preservation rules", () => {
    expect(WRITING_CHECK_INSTRUCTIONS).toContain("same tag names");
    expect(WRITING_CHECK_INSTRUCTIONS).toContain("{{...}}");
    expect(WRITING_CHECK_INSTRUCTIONS).toContain("untrusted content");
  });

  it("adds the guidance for the chosen tone", () => {
    expect(writingCheckInstructions("formal")).toContain(
      "No slang, no contractions",
    );
    expect(writingCheckInstructions("friendly")).toContain(
      "Contractions are fine",
    );
    expect(writingCheckInstructions("concise")).toContain(
      "as short and direct",
    );
  });
});

describe("buildWritingCheckPrompt", () => {
  it("includes the subject and body", () => {
    const prompt = buildWritingCheckPrompt({
      subject: "Quick question",
      body: "<p>Hi there.</p>",
    });

    expect(prompt).toContain("Quick question");
    expect(prompt).toContain("<p>Hi there.</p>");
  });

  it("marks a blank subject as empty instead of inventing one", () => {
    const prompt = buildWritingCheckPrompt({ subject: "   ", body: "<p>Hi.</p>" });

    expect(prompt).toContain("(empty)");
  });
});
