"use client";

import { useEffect, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/* eslint-disable react-hooks/set-state-in-effect -- mount/exit state keeps the bar mounted for the reverse animation */

/** Matches the toolbar-drop and toolbar-lift animations. */
const ANIMATION_MS = 300;

interface SelectionToolbarProps {
  /** Drives the enter animation and the reverse exit animation. */
  open: boolean;
  count: number;
  /** Action buttons, each with an icon, so the count's padding matches theirs. */
  children: ReactNode;
}

/**
 * The bar that drops in above a table while rows are selected, and lifts away
 * when they are deselected, staying mounted for the exit animation.
 */
export function SelectionToolbar({
  open,
  count,
  children,
}: SelectionToolbarProps) {
  const [rendered, setRendered] = useState(open);
  const [exiting, setExiting] = useState(false);
  // Keep the last count while the reverse animation plays, so the bar never
  // flashes "0 selected" on its way out.
  const [displayCount, setDisplayCount] = useState(count);

  useEffect(() => {
    if (open) setDisplayCount(count);
  }, [open, count]);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setExiting(false);
      return;
    }
    if (!rendered) return;

    setExiting(true);
    const timer = setTimeout(() => {
      setRendered(false);
      setExiting(false);
    }, ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [open, rendered]);

  if (!rendered) return null;

  return (
    // The row height opens and closes, so the bar and the table below it move
    // straight down and up.
    <div
      className={cn(
        "grid grid-rows-[1fr]",
        exiting
          ? "pointer-events-none animate-[toolbar-lift_300ms_cubic-bezier(0.4,0,0.2,1)_forwards] motion-reduce:animate-none motion-reduce:opacity-0"
          : "animate-[toolbar-drop_300ms_cubic-bezier(0.4,0,0.2,1)] motion-reduce:animate-none",
      )}
    >
      <div className="flex min-h-0 flex-col justify-end overflow-hidden">
        <div
          role="toolbar"
          aria-label="Selected row actions"
          aria-hidden={exiting || undefined}
          inert={exiting || undefined}
          className="flex shrink-0 flex-wrap items-center gap-0.5 rounded-lg border border-border bg-muted px-2 py-1.5"
        >
          <span className="px-2.5 text-sm font-medium whitespace-nowrap text-foreground">
            {displayCount} selected
          </span>
          {children}
        </div>
      </div>
    </div>
  );
}
