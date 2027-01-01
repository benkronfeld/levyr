"use client";

import { cn } from "@/lib/utils";

interface ListOptionProps {
  name: string;
  /** White when chosen; "indeterminate" marks a partial bulk selection. */
  selected: boolean | "indeterminate";
  onToggle: () => void;
}

/** One list row in a picker: white when chosen or hovered, grey otherwise. */
export function ListOption({ name, selected, onToggle }: ListOptionProps) {
  return (
    <button
      type="button"
      aria-pressed={selected === "indeterminate" ? "mixed" : selected}
      onClick={onToggle}
      className={cn(
        "block w-full cursor-pointer truncate py-1.5 text-left text-sm outline-none transition-colors hover:text-foreground focus-visible:text-foreground",
        selected === true
          ? "text-foreground"
          : selected === "indeterminate"
            ? "text-foreground/70"
            : "text-muted-foreground",
      )}
    >
      {name}
    </button>
  );
}
