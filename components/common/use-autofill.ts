"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  AUTOFILL_MAX_IDS,
  type AutofillKind,
  type AutofillResponse,
  type AutofillRowResult,
} from "@/lib/autofill/types";
import { queueBios } from "@/lib/bio/client-queue";

/** How long a "Not found" notice stays in its cell. */
const NOTICE_MS = 4_000;
const GENERIC_ERROR = "Could not autofill. Try again.";
const NOTICE_TEXT = "Not found";

export interface UseAutofillOptions {
  kind: AutofillKind;
  onRefresh: () => void;
}

export interface AutofillController {
  running: boolean;
  /** key `${rowId}:${field}` -> saved value shown while the row refreshes. */
  values: ReadonlyMap<string, string>;
  /** key `${rowId}:${field}` -> "Not found" until its timer clears it. */
  notices: ReadonlyMap<string, string>;
  error: string | null;
  run: (ids: readonly string[]) => Promise<void>;
  /** Drops a transient value so a cleared field does not reappear. */
  clearValue: (key: string) => void;
  /** Drops every transient value for one row after a full-row edit. */
  clearRow: (rowId: string) => void;
}

function cellKey(rowId: string, field: string): string {
  return `${rowId}:${field}`;
}

function chunkIds(ids: readonly string[]): string[][] {
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += AUTOFILL_MAX_IDS) {
    chunks.push(ids.slice(index, index + AUTOFILL_MAX_IDS));
  }
  return chunks;
}

/** Reads the route's short `message` when present, else the generic copy. */
async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as unknown;
    if (
      typeof body === "object" &&
      body !== null &&
      typeof (body as { message?: unknown }).message === "string"
    ) {
      const message = (body as { message: string }).message.trim();
      if (message !== "") return message;
    }
  } catch {
    // An unreadable error body still means the request failed.
  }
  return GENERIC_ERROR;
}

function isAutofillResponse(value: unknown): value is AutofillResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as { results?: unknown }).results)
  );
}

/**
 * Runs the autofill action for a table selection. Ids are chunked to the
 * route's limit and posted sequentially; each response is merged immediately
 * so cells update as chunks arrive. Not-found fields show a short-lived
 * notice. One refresh at the end brings the saved rows back from the server.
 */
export function useAutofill({
  kind,
  onRefresh,
}: UseAutofillOptions): AutofillController {
  const [running, setRunning] = useState(false);
  const [values, setValues] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [notices, setNotices] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [error, setError] = useState<string | null>(null);

  const runningRef = useRef(false);
  const mountedRef = useRef(true);
  const timersRef = useRef<Map<string, number>>(new Map());
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    mountedRef.current = true;
    const timers = timersRef.current;

    return () => {
      mountedRef.current = false;
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const run = useCallback(
    async (ids: readonly string[]): Promise<void> => {
      if (runningRef.current) return;

      const unique = [...new Set(ids)];
      if (unique.length === 0) return;

      runningRef.current = true;
      setRunning(true);
      setError(null);

      function scheduleNoticeClear(key: string): void {
        const existing = timersRef.current.get(key);
        if (existing !== undefined) window.clearTimeout(existing);

        const timer = window.setTimeout(() => {
          timersRef.current.delete(key);
          if (!mountedRef.current) return;
          setNotices((previous) => {
            if (!previous.has(key)) return previous;
            const next = new Map(previous);
            next.delete(key);
            return next;
          });
        }, NOTICE_MS);

        timersRef.current.set(key, timer);
      }

      function applyResults(results: readonly AutofillRowResult[]): void {
        if (!mountedRef.current) return;

        const valueUpdates: [string, string][] = [];
        const noticeUpdates: [string, string][] = [];

        for (const row of results) {
          for (const [field, value] of Object.entries(row.values ?? {})) {
            valueUpdates.push([cellKey(row.id, field), value]);
          }
          for (const field of row.not_found ?? []) {
            noticeUpdates.push([cellKey(row.id, field), NOTICE_TEXT]);
          }
        }

        if (valueUpdates.length > 0) {
          setValues((previous) => {
            const next = new Map(previous);
            for (const [key, value] of valueUpdates) next.set(key, value);
            return next;
          });

          // A saved value supersedes any "Not found" notice still showing.
          setNotices((previous) => {
            let next: Map<string, string> | null = null;
            for (const [key] of valueUpdates) {
              if (!previous.has(key)) continue;
              next ??= new Map(previous);
              next.delete(key);
            }
            return next ?? previous;
          });
          for (const [key] of valueUpdates) {
            const timer = timersRef.current.get(key);
            if (timer === undefined) continue;
            window.clearTimeout(timer);
            timersRef.current.delete(key);
          }
        }

        if (noticeUpdates.length > 0) {
          setNotices((previous) => {
            const next = new Map(previous);
            for (const [key, value] of noticeUpdates) next.set(key, value);
            return next;
          });
          for (const [key] of noticeUpdates) scheduleNoticeClear(key);
        }
      }

      try {
        for (const chunk of chunkIds(unique)) {
          const response = await fetch("/api/autofill", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ kind, ids: chunk }),
          });

          if (!response.ok) {
            const message = await readErrorMessage(response);
            if (mountedRef.current) setError(message);
            return;
          }

          const body = (await response.json()) as unknown;
          if (!isAutofillResponse(body)) {
            if (mountedRef.current) setError(GENERIC_ERROR);
            return;
          }

          applyResults(body.results);
          // Bios are generated one per request, after the fields they draw on;
          // a saved bio is returned as is, at no cost.
          queueBios(kind, chunk);
        }
      } catch {
        if (mountedRef.current) setError(GENERIC_ERROR);
      } finally {
        runningRef.current = false;
        if (mountedRef.current) {
          setRunning(false);
          onRefreshRef.current();
        }
      }
    },
    [kind],
  );

  const clearValue = useCallback((key: string) => {
    setValues((previous) => {
      if (!previous.has(key)) return previous;
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
  }, []);

  const clearRow = useCallback((rowId: string) => {
    const prefix = `${rowId}:`;
    setValues((previous) => {
      let next: Map<string, string> | null = null;
      for (const key of previous.keys()) {
        if (!key.startsWith(prefix)) continue;
        next ??= new Map(previous);
        next.delete(key);
      }
      return next ?? previous;
    });
  }, []);

  return { running, values, notices, error, run, clearValue, clearRow };
}
