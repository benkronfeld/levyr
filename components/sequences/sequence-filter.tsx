"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { InboxSequenceOption } from "@/lib/inbox/types";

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
 */
export function SequenceFilter({ sequences, value, label }: SequenceFilterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function change(next: string) {
    const href = next === ALL ? pathname : `${pathname}?sequence_id=${next}`;
    startTransition(() => {
      router.replace(href, { scroll: false });
    });
  }

  return (
    <Select value={value ?? ALL} onValueChange={change} disabled={pending}>
      <SelectTrigger size="sm" aria-label={label} className="min-w-[11rem]">
        <SelectValue placeholder="All sequences" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All sequences</SelectItem>
        {sequences.map((sequence) => (
          <SelectItem key={sequence.id} value={sequence.id}>
            {sequence.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
