import { describe, expect, it } from "vitest";

import { extractGroundedSentences } from "./text";

const CORPUS =
  "Acme Robotics builds warehouse automation for manufacturers. It serves regional logistics operators.";

describe("extractGroundedSentences", () => {
  it("keeps grounded sentences and drops invented ones", () => {
    expect(
      extractGroundedSentences(
        "Acme Robotics builds warehouse automation. Sailing ships cross oceans.",
        CORPUS,
      ),
    ).toBe("Acme Robotics builds warehouse automation.");
  });

  it("is null when nothing is grounded", () => {
    expect(extractGroundedSentences("Sailing ships cross oceans.", CORPUS)).toBeNull();
    expect(extractGroundedSentences("Acme Robotics builds automation.", "")).toBeNull();
  });
});
