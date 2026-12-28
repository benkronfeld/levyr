import { AsyncLocalStorage } from "node:async_hooks";

/**
 * One time limit for a whole add or autofill request, so slow lookups can never
 * run it past the route's `maxDuration` and lose the record. It also remembers
 * the lookups that found nothing, so one request never waits on them twice.
 */

interface Deadline {
  endsAt: number;
  misses: Set<string>;
}

/** Just inside the 300 seconds those routes are allowed. */
export const REQUEST_BUDGET_MS = 280_000;

const storage = new AsyncLocalStorage<Deadline>();

export function withRequestDeadline<T>(
  run: () => Promise<T>,
  budgetMs = REQUEST_BUDGET_MS,
): Promise<T> {
  if (storage.getStore() !== undefined) return run();
  return storage.run(
    { endsAt: Date.now() + budgetMs, misses: new Set() },
    run,
  );
}

/** Time left in the request; unlimited outside one. */
export function remainingMs(): number {
  const held = storage.getStore();
  return held === undefined ? Infinity : held.endsAt - Date.now();
}

/** The lookups of this request that found nothing; null outside one. */
export function requestMisses(): Set<string> | null {
  return storage.getStore()?.misses ?? null;
}
