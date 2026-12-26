import { AsyncLocalStorage } from "node:async_hooks";

import type { UsageFeature } from "./types";

const storage = new AsyncLocalStorage<UsageFeature>();

/** Attributes every paid request made inside `fn` to `feature`. */
export function withUsageFeature<T>(feature: UsageFeature, fn: () => T): T {
  return storage.run(feature, fn);
}

export function currentUsageFeature(): UsageFeature {
  return storage.getStore() ?? "unattributed";
}
