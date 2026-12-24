"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils";

/** Replies arrive through the poll every five minutes; a minute is plenty. */
const POLL_INTERVAL_MS = 60_000;

interface InboxUnreadValue {
  /** Unread replies across all sequences. */
  count: number;
  /** Refetches the count, for example after the Inbox marks a thread read. */
  refresh: () => void;
  /** Applies a count the server just returned. */
  setCount: (count: number) => void;
}

const InboxUnreadContext = createContext<InboxUnreadValue | null>(null);

/** Used only if a nav renders outside the provider; never shows a badge. */
const EMPTY: InboxUnreadValue = {
  count: 0,
  refresh: () => {},
  setCount: () => {},
};

function readCount(value: unknown): number | null {
  if (typeof value !== "object" || value === null) return null;
  const count = (value as Record<string, unknown>).count;
  return typeof count === "number" && Number.isFinite(count) && count >= 0
    ? count
    : null;
}

/**
 * Keeps the Inbox nav badge in sync across the shell. Polls a small count
 * endpoint while the tab is visible, refetches when the tab regains focus, and
 * exposes `setCount` so opening a thread can apply the server's new count
 * without another round trip.
 */
export function InboxUnreadProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [refreshToken, setRefreshToken] = useState(0);

  const refresh = useCallback(() => {
    setRefreshToken((token) => token + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    async function load() {
      if (inFlight || document.visibilityState === "hidden") return;
      inFlight = true;

      try {
        const response = await fetch("/api/inbox/unread", {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!response.ok) return;

        const next = readCount(await response.json());
        if (!cancelled && next !== null) setCount(next);
      } catch {
        // A transient failure keeps the last known count; the next poll retries.
      } finally {
        inFlight = false;
      }
    }

    function loadWhenVisible() {
      if (document.visibilityState === "visible") void load();
    }

    void load();
    const interval = window.setInterval(load, POLL_INTERVAL_MS);
    document.addEventListener("visibilitychange", loadWhenVisible);
    window.addEventListener("focus", loadWhenVisible);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", loadWhenVisible);
      window.removeEventListener("focus", loadWhenVisible);
    };
  }, [refreshToken]);

  return (
    <InboxUnreadContext.Provider value={{ count, refresh, setCount }}>
      {children}
    </InboxUnreadContext.Provider>
  );
}

export function useInboxUnread(): InboxUnreadValue {
  return useContext(InboxUnreadContext) ?? EMPTY;
}

/** The unread count circle. Renders nothing when there is nothing unread. */
export function InboxUnreadBadge({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  if (count <= 0) return null;

  return (
    <span
      className={cn(
        "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-medium leading-none text-black tabular-nums",
        className,
      )}
    >
      <span className="sr-only">
        {count === 1 ? "1 unread" : `${count} unread`}
      </span>
      <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
    </span>
  );
}
