import { afterEach, describe, expect, it, vi } from "vitest";

import {
  claimSave,
  FindCancelledError,
  onFindCancelled,
  stopIfCancelled,
  withFindLimit,
  withinFindLimit,
} from "./limit";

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

  it("gives up a slow extra in time to still save the record", async () => {
    vi.useFakeTimers();
    const found = withFindLimit(undefined, async () => {
      const email = await withinFindLimit(never(), null);
      claimSave();
      return { email };
    });
    await vi.advanceTimersByTimeAsync(53_000);

    await expect(found).resolves.toEqual({ email: null });
  });

  it("undoes earlier writes and starts no more steps once cancelled", async () => {
    const cancel = new AbortController();
    const undo = vi.fn(async () => undefined);
    const next = vi.fn();
    let finish = () => {};
    const found = withFindLimit(cancel.signal, async () => {
      onFindCancelled(undo);
      await new Promise<void>((resolve) => (finish = resolve));
      stopIfCancelled();
      next();
    });
    cancel.abort();

    await expect(found).rejects.toThrow(FindCancelledError);
    expect(undo).toHaveBeenCalledOnce();
    finish();
    await Promise.resolve();
    expect(next).not.toHaveBeenCalled();
  });

  it("undoes a write that lands after the search was cancelled", async () => {
    const cancel = new AbortController();
    const undo = vi.fn(async () => undefined);
    let finish = () => {};
    const found = withFindLimit(cancel.signal, async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      await onFindCancelled(undo);
    });
    cancel.abort();
    await expect(found).rejects.toThrow(FindCancelledError);

    finish();
    await vi.waitFor(() => expect(undo).toHaveBeenCalledOnce());
  });
});
