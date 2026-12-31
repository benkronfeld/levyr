import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { after } from "next/server";

/**
 * The time limit on Find contact and Find company. A search that is cancelled
 * or still running at the cut-off saves nothing. Once the record is claimed for
 * saving it is always reported as added, and slow extras finish afterwards.
 */

/** Both are inside the 60 seconds the dialog waits. */
const SEARCH_MS = 55_000;
const ANSWER_MS = 58_000;
/** Extras wanted in the record are given up here, leaving time to save it. */
const SAVE_BY_MS = 53_000;

export class FindCancelledError extends Error {}

interface Limit {
  signal: AbortSignal;
  saveBy: number;
  endsAt: number;
  saving: boolean;
  /** Undoes what was written on the way to a record that was never saved. */
  undo: (() => Promise<unknown>)[];
}

const storage = new AsyncLocalStorage<Limit>();

/** Keeps the function running for `work` after the request is answered. */
export function keepAlive(work: Promise<unknown>): void {
  try {
    after(() => work);
  } catch {
    // Outside a request there is nothing to keep the work alive for.
  }
}

export async function withFindLimit<T>(
  cancel: AbortSignal | undefined,
  work: () => Promise<T>,
): Promise<T> {
  const stop = new AbortController();
  const limit: Limit = {
    signal: stop.signal,
    saveBy: Date.now() + SAVE_BY_MS,
    endsAt: Date.now() + ANSWER_MS,
    saving: false,
    undo: [],
  };
  const abort = () => stop.abort();
  if (cancel?.aborted) abort();
  cancel?.addEventListener("abort", abort);
  const timer = setTimeout(abort, SEARCH_MS);

  const cancelled = new Promise<never>((_, reject) => {
    const fail = () => {
      if (!limit.saving) reject(new FindCancelledError());
    };
    if (stop.signal.aborted) fail();
    stop.signal.addEventListener("abort", fail);
  });

  let running: Promise<T> | undefined;
  try {
    running = storage.run(limit, work);
    return await Promise.race([running, cancelled]);
  } catch (error) {
    if (error instanceof FindCancelledError) {
      const cleanup = Promise.allSettled(
        limit.undo.splice(0).map((undo) => undo()),
      );
      // The abandoned step may still write and undo, so it is waited for too.
      keepAlive(Promise.allSettled([cleanup, running]));
      await cleanup;
    }
    throw error;
  } finally {
    clearTimeout(timer);
    cancel?.removeEventListener("abort", abort);
  }
}

/** True once a find is off with nothing saved; false outside a find. */
function findStopped(): boolean {
  const limit = storage.getStore();
  return limit !== undefined && limit.signal.aborted && !limit.saving;
}

/** Call before each paid or writing step, so a stopped search starts no more. */
export function stopIfCancelled(): void {
  if (findStopped()) throw new FindCancelledError();
}

/** Registers how to remove a row written before the record itself. */
export async function onFindCancelled(
  undo: () => Promise<unknown>,
): Promise<void> {
  if (!findStopped()) {
    storage.getStore()?.undo.push(undo);
    return;
  }
  await undo().catch(() => undefined);
}

/** Call just before the record is written; throws once the search is off. */
export function claimSave(): void {
  const limit = storage.getStore();
  if (limit === undefined) return;
  if (limit.signal.aborted) throw new FindCancelledError();
  limit.saving = true;
}

/**
 * Time left for the current step: until the record must be saved, then until
 * the answer is due. Unlimited outside a find.
 */
export function findTimeLeft(): number {
  const limit = storage.getStore();
  return limit === undefined
    ? Infinity
    : Math.max(0, (limit.saving ? limit.endsAt : limit.saveBy) - Date.now());
}

/**
 * Waits for an extra only while there is time, then answers with `fallback`
 * and lets the extra finish after the response.
 */
export async function withinFindLimit<T>(
  extra: Promise<T>,
  fallback: T,
): Promise<T> {
  const left = findTimeLeft();
  if (left === Infinity) return extra;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<{ late: true }>((resolve) => {
    timer = setTimeout(() => resolve({ late: true }), left);
  });
  const first = await Promise.race([
    extra.then((value) => ({ late: false as const, value })),
    late,
  ]);
  clearTimeout(timer);
  if (!first.late) return first.value;
  keepAlive(extra.catch(() => undefined));
  return fallback;
}
