"use client";

import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { PopupData } from "@/lib/profile/popup";
import type { PersonProfile } from "@/lib/profile/types";

/**
 * Hands the popups what the page loaded, and fetches the Gmail side of emailed
 * people's history in the background so it is there on click.
 */

const PREFETCH_LIMIT = 25;
const CONCURRENCY = 2;
/** A prefetched history is read again after this long. */
const FRESH_MS = 5 * 60 * 1000;

interface Fetched {
  stamp: string;
  at: number;
  /** Null when the read failed. */
  profile: PersonProfile | null;
}

/** In memory only, so a full reload starts clean. */
let fetched: ReadonlyMap<string, Fetched> = new Map();
const EMPTY: ReadonlyMap<string, Fetched> = new Map();
const inFlight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function read(id: string, stamp: string): Promise<void> {
  let profile: PersonProfile | null = null;
  try {
    const response = await fetch(`/api/leads/${id}/profile`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (response.ok) {
      const body = (await response.json()) as { profile?: PersonProfile };
      if (Array.isArray(body.profile?.history)) profile = body.profile;
    }
  } catch {
    // The stored history stays on screen.
  }
  fetched = new Map(fetched).set(id, { stamp, at: Date.now(), profile });
  for (const listener of listeners) listener();
}

function prefetch(id: string, stamp: string): Promise<void> {
  const held = fetched.get(id);
  if (
    held?.profile &&
    held.stamp === stamp &&
    Date.now() - held.at < FRESH_MS
  ) {
    return Promise.resolve();
  }
  const key = `${id}:${stamp}`;
  let running = inFlight.get(key);
  if (running === undefined) {
    running = read(id, stamp).finally(() => inFlight.delete(key));
    inFlight.set(key, running);
  }
  return running;
}

const Context = createContext<PopupData | null>(null);

export function PopupDataProvider({
  data,
  children,
}: {
  data: PopupData | undefined;
  children: ReactNode;
}) {
  useEffect(() => {
    if (data === undefined) return;
    let cancelled = false;
    const queue = data.pending.slice(0, PREFETCH_LIMIT);

    async function work() {
      for (let next = queue.shift(); next && !cancelled; next = queue.shift()) {
        await prefetch(next.id, next.stamp);
      }
    }
    for (let worker = 0; worker < CONCURRENCY; worker += 1) void work();

    return () => {
      cancelled = true;
    };
  }, [data]);

  return <Context.Provider value={data ?? null}>{children}</Context.Provider>;
}

export function usePopupData(): PopupData | null {
  return useContext(Context);
}

/**
 * A person's preloaded popup data, or null when the page did not load it. An
 * emailed person not yet prefetched (past the limit, or a stale copy) is read
 * now, behind the stored history.
 */
export function usePersonData(id: string): PersonProfile | null {
  const data = useContext(Context);
  const all = useSyncExternalStore(
    subscribe,
    () => fetched,
    () => EMPTY,
  );
  const stamp = data?.pending.find((row) => row.id === id)?.stamp;

  useEffect(() => {
    if (stamp !== undefined) void prefetch(id, stamp);
  }, [id, stamp]);

  const stored = data?.people[id] ?? null;
  if (stored === null || stamp === undefined) return stored;

  const full = all.get(id);
  if (full === undefined || full.stamp !== stamp) return stored;
  if (full.profile === null) return { ...stored, history_partial: true };
  return {
    ...stored,
    history: full.profile.history,
    history_partial: full.profile.history_partial,
  };
}
