import { describe, expect, it } from "vitest";

import { acceptSummary, fallbackSummary } from "./summary";

describe("fallbackSummary", () => {
  it("takes the subject's first words without reply prefixes", () => {
    expect(fallbackSummary("Re: Fwd: Quick question")).toBe("Quick question");
    expect(fallbackSummary("one two three four five six seven eight")).toBe(
      "one two three four five six seven",
    );
    expect(fallbackSummary(" ")).toBe("(no subject)");
  });
});

describe("acceptSummary", () => {
  it("tidies a short line and refuses an empty or long one", () => {
    expect(acceptSummary(" Asked for a  short call. ")).toBe(
      "Asked for a short call",
    );
    expect(acceptSummary("")).toBeNull();
    expect(acceptSummary("a b c d e f g h i")).toBeNull();
  });
});
