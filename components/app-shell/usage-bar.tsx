"use client";

import { useEffect, useState } from "react";

import {
  DEMO_BAR_LABEL,
  parseUsageBar,
  WONDEV_BAR_LABEL,
  type UsageBarData,
} from "@/lib/usage/month";
import { formatShare, formatUsd } from "@/lib/usage/report";
import { cn } from "@/lib/utils";

/** The last value seen, shown while the next one loads. Gone on a reload. */
const lastSeen: { app: UsageBarData | null; demo: UsageBarData | null } = {
  app: null,
  demo: null,
};

async function fetchBar(
  demo: boolean,
  signal: AbortSignal,
): Promise<UsageBarData | null> {
  const response = await fetch(demo ? "/api/demo/credit" : "/api/usage/month", {
    cache: "no-store",
    signal,
  });
  if (!response.ok) return null;
  const body: unknown = await response.json();
  return parseUsageBar(
    demo ? (body as { searches?: unknown } | null)?.searches : body,
  );
}

/** Reads the bar and remembers it. Null when it cannot be read. */
async function loadBar(
  demo: boolean,
  signal: AbortSignal,
): Promise<UsageBarData | null> {
  const next = await fetchBar(demo, signal).catch(() => null);
  if (next !== null) lastSeen[demo ? "demo" : "app"] = next;
  return next;
}

/** Reads the bar with the page, so the pop-out opens with it already there. */
export function usePreloadUsage(demo = false): void {
  useEffect(() => {
    const controller = new AbortController();
    void loadBar(demo, controller.signal);
    return () => controller.abort();
  }, [demo]);
}

function formatAmount(data: UsageBarData, value: number): string {
  return data.unit === "usd"
    ? formatUsd(value)
    : value.toLocaleString("en-US");
}

/**
 * This month's usage under the name in the account pop-out. The pop-out mounts
 * its content on open, so every opening fetches again.
 */
export function UsageBar({ demo = false }: { demo?: boolean }) {
  const key = demo ? "demo" : "app";
  const [data, setData] = useState(lastSeen[key]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    loadBar(demo, controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      if (next === null) setFailed(true);
      else setData(next);
    });
    return () => controller.abort();
  }, [demo]);

  if (data === null) {
    // Holds the bar's shape in the rare case it is opened before the first read.
    return (
      <div className="px-2 pb-2 text-xs text-muted-foreground">
        <p>{failed ? "Usage unavailable" : demo ? DEMO_BAR_LABEL : WONDEV_BAR_LABEL}</p>
        <div className="mt-0.5 flex h-4 items-center">
          <div className="h-1 flex-1 rounded-full bg-secondary" />
        </div>
      </div>
    );
  }

  const full = data.share !== null && data.share >= 1;
  const percent =
    data.share === null ? 0 : Math.min(Math.max(data.share, 0), 1) * 100;
  const figure =
    data.share === null
      ? formatAmount(data, data.used)
      : formatShare(data.share);

  return (
    <div className="px-2 pb-2 text-xs text-muted-foreground">
      <p className="truncate">{data.label}</p>
      <div className="mt-0.5 flex items-center gap-2">
        <div
          role="meter"
          aria-label={data.label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent)}
          aria-valuetext={figure}
          className="ml-[0.5px] h-1 flex-1 rounded-full bg-secondary"
        >
          <div
            className={cn(
              "h-full rounded-full",
              full ? "bg-destructive" : "bg-[#6d4aff]",
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
        <span
          className={cn(
            "group/figure grid shrink-0 justify-items-start tabular-nums",
            full && "text-destructive",
          )}
        >
          {data.unit === "usd" && data.share !== null ? (
            // Both hold one grid cell and start at one point, so neither the bar
            // nor the space after it changes on hover.
            <>
              <span className="col-start-1 row-start-1 group-hover/figure:invisible">
                {figure}
              </span>
              <span className="invisible col-start-1 row-start-1 group-hover/figure:visible">
                {formatAmount(data, data.used)}
              </span>
            </>
          ) : (
            figure
          )}
        </span>
      </div>
    </div>
  );
}
