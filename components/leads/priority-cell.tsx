"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon } from "lucide-react";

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

/**
 * A table cell that shows a contact's or company's priority in its color and opens a small
 * menu of Low, Medium, and High. Choosing the level already set clears the
 * priority. The badge updates immediately and reverts if the save fails.
 */
export function PriorityCell({ priority, leadName, onSelect }: PriorityCellProps) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(priority);
  const [pending, setPending] = useState(false);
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
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Priority for ${leadName}`}
          className="flex min-h-7 items-center rounded px-1 py-0.5 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none"
        >
          {current === null ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            <Badge
              variant="outline"
              className={cn("font-normal", PRIORITY_BADGE_CLASS[current])}
            >
              {PRIORITY_LABELS[current]}
            </Badge>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-40 p-1">
        <div
          role="radiogroup"
          aria-label={`Priority for ${leadName}`}
          className="space-y-0.5"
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
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <span
                aria-hidden="true"
                className={cn("size-2.5 shrink-0 rounded-full", PRIORITY_DOT_CLASS[value])}
              />
              <span className="flex-1">{PRIORITY_LABELS[value]}</span>
              {current === value ? (
                <CheckIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-muted-foreground"
                />
              ) : null}
            </button>
          ))}
        </div>

        {error !== null ? (
          <p role="alert" className="px-2 pt-1 pb-0.5 text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
