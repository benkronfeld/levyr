"use client";

import { MinusIcon } from "lucide-react";

import { cn } from "@/lib/utils";

interface ListOptionProps {
  name: string;
  /** Highlighted when chosen; "indeterminate" marks a partial bulk selection. */
  selected: boolean | "indeterminate";
  onToggle: () => void;
}

/**
 * One list row in a picker. Tapping the row toggles it — a Levyr-blue
 * highlight means the list is chosen, no highlight means it is not.
 */
export function ListOption({ name, selected, onToggle }: ListOptionProps) {
  const active = selected === true;
  const partial = selected === "indeterminate";

  return (
    <button
      type="button"
      aria-pressed={partial ? "mixed" : active}
      onClick={onToggle}
      className={cn(
        "flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors",
        active
          ? "bg-brand/10 font-medium text-foreground"
          : partial
            ? "bg-brand/5 text-foreground ring-1 ring-brand/30 ring-inset"
            : "text-foreground/90 hover:bg-accent",
      )}
    >
      <span className="min-w-0 truncate">{name}</span>
      {partial ? (
        <MinusIcon aria-hidden="true" className="size-4 shrink-0 text-brand" />
      ) : null}
    </button>
  );
}
