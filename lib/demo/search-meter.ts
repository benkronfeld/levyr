import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Counts the demo's web searches. `searchTavily` refuses to search on the demo
 * unless it runs inside a meter, so no search goes uncounted.
 */
export interface SearchMeter {
  /** Takes one credit before a search; false when none is left. */
  take: () => Promise<"ok" | "exhausted">;
  /** Set when a search was refused, since callers treat a failure as no result. */
  exhausted: boolean;
  /** Set when the counter could not be reached. */
  failed: boolean;
}

export const searchMeter = new AsyncLocalStorage<SearchMeter>();

/** Throws unless one more search is allowed. */
export async function takeDemoSearch(): Promise<void> {
  const meter = searchMeter.getStore();
  if (meter === undefined) throw new Error("demo search without a meter");

  let result: "ok" | "exhausted";
  try {
    result = await meter.take();
  } catch (error) {
    meter.failed = true;
    throw error;
  }
  if (result !== "ok") {
    meter.exhausted = true;
    throw new Error("demo search credits used up");
  }
}
