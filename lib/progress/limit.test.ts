import { afterEach, describe, expect, it, vi } from "vitest";

import { claimSave, FindCancelledError, withFindLimit } from "./limit";

vi.mock("server-only", () => ({}));

const never = () => new Promise<never>(() => undefined);

describe("withFindLimit", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives up on a search still running at the cut-off", async () => {
    vi.useFakeTimers();
    const found = expect(withFindLimit(undefined, never)).rejects.toThrow(
      FindCancelledError,
    );
    await vi.advanceTimersByTimeAsync(55_000);
    await found;
  });

  it("saves nothing once the caller cancels", async () => {
    const cancel = new AbortController();
    const save = vi.fn();
    let finish = () => {};
    const work = async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      claimSave();
      save();
    };
    const found = withFindLimit(cancel.signal, work);
    cancel.abort();

    await expect(found).rejects.toThrow(FindCancelledError);
    finish();
    await Promise.resolve();
    expect(save).not.toHaveBeenCalled();
  });

  it("reports a record it has started saving, cut-off or not", async () => {
    vi.useFakeTimers();
    const found = withFindLimit(undefined, async () => {
      claimSave();
      await new Promise((resolve) => setTimeout(resolve, 56_000));
      return "saved";
    });
    await vi.advanceTimersByTimeAsync(56_000);

    await expect(found).resolves.toBe("saved");
  });
});
