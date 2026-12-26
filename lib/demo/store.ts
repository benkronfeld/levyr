/**
 * The demo's data store, held in memory. Edits last while the visitor moves
 * around the app; a reload starts again from the fixtures. Client only.
 */

import { useSyncExternalStore } from "react";

import { seedDemoState } from "./fixtures";
import type { DemoState } from "./types";

let state: DemoState | null = null;
const listeners = new Set<() => void>();

function save(next: DemoState): void {
  state = next;
  for (const listener of listeners) listener();
}

/** The current data. Call only in the browser. */
export function getDemoState(): DemoState {
  state ??= seedDemoState(new Date());
  return state;
}

/** Applies `change` to a copy of the data; nothing is kept if it throws. */
export function updateDemoState<T>(change: (draft: DemoState) => T): T {
  const draft = structuredClone(getDemoState());
  const result = change(draft);
  save(draft);
  return result;
}

export function resetDemoState(): void {
  save(seedDemoState(new Date()));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Null on the server and during hydration; render a skeleton then. */
export function useDemoState(): DemoState | null {
  return useSyncExternalStore(subscribe, getDemoState, () => null);
}
