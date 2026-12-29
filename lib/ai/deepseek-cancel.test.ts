import { describe, expect, it, vi } from "vitest";

import {
  claimSave,
  FindCancelledError,
  withFindLimit,
} from "@/lib/progress/limit";

import { generatePlainText } from "./deepseek";

vi.mock("server-only", () => ({}));
const generateText = vi.hoisted(() => vi.fn());
vi.mock("ai", async (original) => ({
  ...(await original<typeof import("ai")>()),
  generateText,
}));

describe("a cancelled find", () => {
  it("sends no further request to the model", async () => {
    const cancel = new AbortController();
    let resume = () => {};
    let outcome: Promise<unknown> = Promise.resolve();
    const found = withFindLimit(cancel.signal, async () => {
      await new Promise<void>((resolve) => (resume = resolve));
      outcome = generatePlainText({ instructions: "i", prompt: "p" });
      await outcome;
      claimSave();
    });
    cancel.abort();
    await expect(found).rejects.toThrow(FindCancelledError);

    resume();
    // Let the abandoned work reach its model call.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(outcome).rejects.toThrow(FindCancelledError);
    expect(generateText).not.toHaveBeenCalled();
  });
});
