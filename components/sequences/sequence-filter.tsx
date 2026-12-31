"use client";

import { usePathname, useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { InboxSequenceOption } from "@/lib/inbox/types";
import { cn } from "@/lib/utils";

const ALL = "all";

interface SequenceFilterProps {
  sequences: InboxSequenceOption[];
  /** The active sequence id, or null for every sequence. */
  value: string | null;
  /** Accessible name for the control, for example "Filter by sequence". */
  label: string;
}

/**
 * Sequence filter shared by the Inbox and Engagement pages. The selection is a
 * URL parameter, so the server page re-runs the query and the list stays
 * bookmarkable; `startTransition` keeps the current rows visible meanwhile.
 *
 * The control is never disabled while loading, because disabling the trigger
 * drops keyboard focus.
 */
export function SequenceFilter({ sequences, value, label }: SequenceFilterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  // Shows the choice at once, and lets the previous one be picked again while
  // the rows are still loading.
  const [selected, setSelected] = useOptimistic(value ?? ALL);

  function change(next: string) {
    const href = next === ALL ? pathname : `${pathname}?sequence_id=${next}`;
    startTransition(() => {
      setSelected(next);
      router.replace(href, { scroll: false });
    });
  }

  return (
    <Select value={selected} onValueChange={change}>
      <SelectTrigger
        size="sm"
        aria-label={label}
        aria-busy={pending}
        // Two thirds of its old width.
        className={cn(
          "w-[7.3125rem] gap-1.5 px-2.5 transition-opacity data-[state=open]:rounded-md data-[state=open]:rounded-b-none",
          pending && "opacity-60",
        )}
      >
        <SelectValue placeholder="All signals" />
      </SelectTrigger>
      {/* No checkmark or hover highlight: the chosen signal is white, the others
          gray until hovered. Every row starts where the text in the box does. */}
      <SelectContent
        className="rounded-t-none rounded-b-md [&_[data-slot=select-item-indicator]]:hidden [&_[role=option]]:px-2.5 [&_[role=option]]:text-muted-foreground [&_[role=option]:focus]:bg-transparent [&_[role=option][data-highlighted]]:text-foreground [&_[role=option][data-state=checked]]:text-foreground"
      >
        <SelectItem value={ALL}>All signals</SelectItem>
        {sequences.map((sequence) => (
          <SelectItem key={sequence.id} value={sequence.id}>
            {sequence.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
