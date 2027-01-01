"use client";

import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { LEAD_PRIORITIES, type LeadPriority } from "@/lib/leads/types";
import { cn } from "@/lib/utils";

const GENERIC_ERROR = "Could not save. Try again.";

export const PRIORITY_LABELS: Record<LeadPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

export const PRIORITY_BADGE_CLASS: Record<LeadPriority, string> = {
  low: "border border-blue-400/60 text-blue-300",
  medium: "border border-amber-400/60 text-amber-300",
  high: "border border-red-400/60 text-red-300",
};

export const PRIORITY_DOT_CLASS: Record<LeadPriority, string> = {
  low: "bg-blue-500",
  medium: "bg-amber-500",
  high: "bg-red-500",
};

interface PriorityCellProps {
  priority: LeadPriority | null;
  /** The row's name, for the accessible label. */
  leadName: string;
  /** Saves the choice; null clears it. Throwing restores the previous value. */
  onSelect: (priority: LeadPriority | null) => Promise<unknown>;
}

interface MenuBox {
  width: number;
  height: number;
  sideOffset: number;
}

/**
 * Places the menu on the table's own lines: its left border on the chip's left
 * border, its right on the column's right border, its top on this row's bottom
 * border and its bottom on that of the row two down. An empty cell's dash
 * starts where a chip would, so the trigger's left edge serves for both. A
 * collapsed 1px border is painted from its cell edge onward, hence the extra
 * pixel.
 */
function measureMenu(trigger: HTMLElement): MenuBox | null {
  const cell = trigger.closest("td");
  const row = cell?.parentElement;
  if (!cell || !row) return null;

  const rowRect = row.getBoundingClientRect();
  const below = row.nextElementSibling?.nextElementSibling;
  // Near the end of the table there is no second row to measure.
  const height = below
    ? below.getBoundingClientRect().bottom - rowRect.bottom
    : rowRect.height * 2;
  const triggerRect = trigger.getBoundingClientRect();

  return {
    width: cell.getBoundingClientRect().right + 1 - triggerRect.left,
    height: height + 1,
    sideOffset: rowRect.bottom - triggerRect.bottom,
  };
}

/**
 * A table cell that shows a contact's or company's priority in its color and opens a small
 * menu of Low, Medium, and High. Choosing the level already set clears the
 * priority. The badge updates immediately and reverts if the save fails.
 */
export function PriorityCell({ priority, leadName, onSelect }: PriorityCellProps) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(priority);
  const [pending, setPending] = useState(false);
  const [box, setBox] = useState<MenuBox | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<string | null>(null);
  // The last value known to be current, so the stale server prop after a save
  // never clobbers the optimistic choice.
  const knownValue = useRef(priority);

  useEffect(() => {
    if (priority === knownValue.current) return;
    knownValue.current = priority;
    setCurrent(priority);
  }, [priority]);

  async function choose(selected: LeadPriority) {
    if (pending) return;
    // Choosing the level that is already set clears the priority.
    const next: LeadPriority | null = selected === current ? null : selected;

    const previous = current;
    setPending(true);
    setError(null);
    setCurrent(next);

    try {
      await onSelect(next);
      knownValue.current = next;
      setOpen(false);
    } catch (caught) {
      setCurrent(previous);
      setError(
        caught instanceof Error && caught.message.trim() !== ""
          ? caught.message
          : GENERIC_ERROR,
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next && triggerRef.current) {
          setBox(measureMenu(triggerRef.current));
        }
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`Priority for ${leadName}`}
          className="flex min-h-7 items-center rounded py-0.5 text-left focus-visible:bg-accent focus-visible:outline-none"
        >
          {current === null ? (
            <span className="-mx-1 rounded-sm px-1 text-muted-foreground hover:bg-accent">
              —
            </span>
          ) : (
            <Badge
              variant="outline"
              className={cn(
                "font-normal hover:bg-accent",
                PRIORITY_BADGE_CLASS[current],
              )}
            >
              {PRIORITY_LABELS[current]}
            </Badge>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={box?.sideOffset}
        className="flex w-40 flex-col rounded-none py-1"
        style={
          box === null
            ? undefined
            : { width: box.width, minHeight: box.height }
        }
      >
        <div
          role="radiogroup"
          aria-label={`Priority for ${leadName}`}
          className="flex flex-1 flex-col"
        >
          {LEAD_PRIORITIES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={current === value}
              disabled={pending}
              onClick={() => {
                void choose(value);
              }}
              className={cn(
                "flex w-full flex-1 items-center gap-1.5 px-1.5 text-left text-xs whitespace-nowrap hover:text-foreground disabled:opacity-50",
                current === value
                  ? "text-foreground"
                  : "text-muted-foreground",
              )}
            >
              <span
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-full", PRIORITY_DOT_CLASS[value])}
              />
              {PRIORITY_LABELS[value]}
            </button>
          ))}
        </div>

        {error !== null ? (
          <p role="alert" className="px-1.5 pt-1 text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
