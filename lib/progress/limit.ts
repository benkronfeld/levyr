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

export class FindCancelledError extends Error {}

interface Limit {
  signal: AbortSignal;
  endsAt: number;
  saving: boolean;
}

const storage = new AsyncLocalStorage<Limit>();

export async function withFindLimit<T>(
  cancel: AbortSignal | undefined,
  work: () => Promise<T>,
): Promise<T> {
  const stop = new AbortController();
  const limit: Limit = {
    signal: stop.signal,
    endsAt: Date.now() + ANSWER_MS,
    saving: false,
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

  try {
    return await Promise.race([storage.run(limit, work), cancelled]);
  } finally {
    clearTimeout(timer);
    cancel?.removeEventListener("abort", abort);
  }
}

/** Call just before the record is written; throws once the search is off. */
export function claimSave(): void {
  const limit = storage.getStore();
  if (limit === undefined) return;
  if (limit.signal.aborted) throw new FindCancelledError();
  limit.saving = true;
}

/** Time left to answer in; unlimited outside a find. */
export function findTimeLeft(): number {
  const limit = storage.getStore();
  return limit === undefined
    ? Infinity
    : Math.max(0, limit.endsAt - Date.now());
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
  const rest = extra.catch(() => undefined);
  try {
    after(() => rest);
  } catch {
    // Outside a request there is nothing to keep the work alive for.
  }
  return fallback;
}
