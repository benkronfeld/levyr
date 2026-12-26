"use client";

/**
 * The list last opened on People and on Companies, so coming back returns to
 * it. Held in memory only: a full page reload starts from the first list again.
 */

import { useSyncExternalStore } from "react";

let remembered: ReadonlyMap<string, string> = new Map();
const EMPTY: ReadonlyMap<string, string> = new Map();
const listeners = new Set<() => void>();

export function rememberList(path: string, listId: string): void {
  if (remembered.get(path) === listId) return;
  remembered = new Map(remembered).set(path, listId);
  for (const listener of listeners) listener();
}

export function withRememberedList(
  lists: ReadonlyMap<string, string>,
  href: string,
): string {
  const listId = lists.get(href);
  return listId === undefined ? href : `${href}?list_id=${listId}`;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Turns a nav href into one that reopens its last list. */
export function useRememberedHref(): (href: string) => string {
  const lists = useSyncExternalStore(
    subscribe,
    () => remembered,
    () => EMPTY,
  );
  return (href) => withRememberedList(lists, href);
}
