import { describe, expect, it } from "vitest";

import { isUnsubscribeText } from "./optout-text";

describe("isUnsubscribeText", () => {
  it.each([
    "unsubscribe",
    "Please unsubscribe me",
    "opt-out",
    "opt out",
    "remove me",
    "do not email",
    "take me off",
    "stop",
    "STOP",
    "please stop emailing me",
    "stop sending these.",
  ])("matches the opt-out text %s", (text) => {
    expect(isUnsubscribeText(text)).toBe(true);
  });

  it("matches opt-out keywords case-insensitively", () => {
    expect(isUnsubscribeText("UNSUBSCRIBE")).toBe(true);
    expect(isUnsubscribeText("Please Remove Me")).toBe(true);
  });

  it.each([
    "stop by the office",
    "I will stop by the office tomorrow",
    "I had to stop using the other vendor",
    "let's stop here, but stay in touch",
    "nonstop",
    "unstoppable",
    "I stopped by yesterday",
    "Weekly newsletter",
    "",
    "   ",
  ])("does not match the benign text %s", (text) => {
    expect(isUnsubscribeText(text)).toBe(false);
  });
});
