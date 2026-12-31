import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  FADE_MS,
  MAX_MS,
  MIN_MS,
  PAGE_MAX_MS,
  PAGE_MIN_MS,
  POLL_MS,
  shouldLeave,
} from "./timing";

const CAP_MS = MAX_MS - FADE_MS;

/** When the screen's poll would leave, for a page ready after `readyAtMs`. */
function leavesAt(readyAtMs: number): number {
  let waited = POLL_MS;
  while (!shouldLeave(waited, waited >= readyAtMs)) waited += POLL_MS;
  return waited;
}

describe("shouldLeave", () => {
  it("holds for the minimum when the page is ready early", () => {
    expect(shouldLeave(0, true)).toBe(false);
    expect(shouldLeave(MIN_MS - 1, true)).toBe(false);
    expect(shouldLeave(MIN_MS, true)).toBe(true);
  });

  it("leaves at the cap when the page is never ready", () => {
    expect(shouldLeave(MIN_MS, false)).toBe(false);
    expect(shouldLeave(CAP_MS - 1, false)).toBe(false);
    expect(shouldLeave(CAP_MS, false)).toBe(true);
    expect(shouldLeave(MAX_MS, false)).toBe(true);
  });

  it("finishes fading within the maximum", () => {
    expect(leavesAt(Infinity) + FADE_MS).toBeLessThanOrEqual(MAX_MS);
  });

  it("waits for a slow page, and no longer than needed", () => {
    const at = leavesAt(7000);
    expect(at).toBeGreaterThanOrEqual(7000);
    expect(at).toBeLessThan(7000 + POLL_MS);
  });

  it("leaves a fast page at the minimum", () => {
    const at = leavesAt(200);
    expect(at).toBeGreaterThanOrEqual(MIN_MS);
    expect(at).toBeLessThan(MIN_MS + POLL_MS);
  });
});

describe("moving between pages", () => {
  const leaves = (waited: number, ready: boolean) =>
    shouldLeave(waited, ready, PAGE_MIN_MS, PAGE_MAX_MS, 0);

  it("holds for two seconds and ends by eight", () => {
    expect(PAGE_MIN_MS).toBe(2000);
    expect(PAGE_MAX_MS).toBe(8000);
    expect(leaves(1999, true)).toBe(false);
    expect(leaves(2000, true)).toBe(true);
    expect(leaves(7999, false)).toBe(false);
    expect(leaves(8000, false)).toBe(true);
  });
});

describe("the stylesheet's hard limit", () => {
  it("matches the maximum", () => {
    const css = readFileSync(
      new URL("../../app/globals.css", import.meta.url),
      "utf8",
    );
    expect(css).toContain(`splash-expire 0s ${MAX_MS / 1000}s`);
  });
});
