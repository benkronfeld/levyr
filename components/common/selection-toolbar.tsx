"use client";

import { useEffect, useState, type ReactNode } from "react";
import { XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/* eslint-disable react-hooks/set-state-in-effect -- mount/exit state keeps the bar mounted for the reverse animation */

/** Matches the dropdown menus' 150ms enter/exit animation. */
const ANIMATION_MS = 150;

interface SelectionToolbarProps {
  /** Drives the enter animation and the reverse exit animation. */
  open: boolean;
  count: number;
  onClear: () => void;
  /** Action buttons, listed inline while rows are selected. */
  children: ReactNode;
}

/**
 * The bar that drops in above a table while rows are selected. It borrows the
 * dropdown-menu motion: fade + zoom + slide from the top on open, and the
 * reverse on close, staying mounted for the exit animation.
 */
export function SelectionToolbar({
  open,
  count,
  onClear,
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
    <div
      role="toolbar"
      aria-label="Selected row actions"
      aria-hidden={exiting || undefined}
      inert={exiting || undefined}
      className={cn(
        "flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted py-1.5 pr-2 pl-3",
        exiting
          ? "pointer-events-none animate-out fade-out-0 zoom-out-95 slide-out-to-top-2 duration-150 fill-mode-forwards motion-reduce:animate-none motion-reduce:opacity-0"
          : "animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 duration-150 motion-reduce:animate-none",
      )}
    >
      <span className="mr-2 text-sm font-medium whitespace-nowrap text-foreground">
        {displayCount} selected
      </span>
      <div className="flex flex-wrap items-center gap-0.5">{children}</div>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Clear selection"
        className="ml-auto text-muted-foreground hover:text-foreground"
        onClick={onClear}
      >
        <XIcon aria-hidden="true" />
      </Button>
    </div>
  );
}
