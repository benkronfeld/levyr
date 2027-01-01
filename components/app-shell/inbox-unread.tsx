"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";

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
 * without another round trip. A 401 from the poll shows a "Session ended"
 * banner instead of redirecting, so an open draft is not lost.
 */
export function InboxUnreadProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [refreshToken, setRefreshToken] = useState(0);
  const [sessionEnded, setSessionEnded] = useState(false);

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
        if (response.status === 401) {
          if (!cancelled) setSessionEnded(true);
          return;
        }
        if (!response.ok) return;
        if (!cancelled) setSessionEnded(false);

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
      {sessionEnded ? <SessionEndedBanner /> : null}
    </InboxUnreadContext.Provider>
  );
}

function SessionEndedBanner() {
  return (
    <div
      role="alert"
      // Keeps a click here from dismissing an open dialog and losing its draft.
      onPointerDown={(event) => event.stopPropagation()}
      className="pointer-events-auto fixed inset-x-3 bottom-3 z-[60] mx-auto flex w-fit flex-wrap items-center justify-center gap-x-2 rounded-md border border-border bg-card px-4 py-2 text-sm text-foreground shadow-lg"
    >
      <span>Session ended.</span>
      <Link
        href="/login"
        target="_blank"
        rel="noopener"
        prefetch={false}
        className="rounded font-medium text-brand underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Sign in again
      </Link>
    </div>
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
        "inline-flex size-[15px] shrink-0 items-center justify-center rounded-full bg-[#6d4aff] font-semibold leading-none tabular-nums text-white",
        // "99+" needs smaller type to stay inside the circle.
        count > 99 ? "text-[6px]" : "text-[8.5px]",
        className,
      )}
    >
      <span className="sr-only">
        {count === 1 ? "1 unread" : `${count} unread`}
      </span>
      {/* Trimmed to the digits' own height, so they sit dead centre. */}
      <span aria-hidden="true" className="[text-box:trim-both_cap_alphabetic]">
        {count > 99 ? "99+" : count}
      </span>
    </span>
  );
}
