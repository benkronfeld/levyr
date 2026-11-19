import { Badge } from "@/components/ui/badge";
import type { SequenceListRow, SequenceRow } from "@/lib/sequences/types";
import { cn } from "@/lib/utils";

type DisplayStatus = "draft" | "active" | "paused" | "completed";

interface SequenceStatusBadgeProps {
  status: SequenceRow["status"];
  /** A non-null `paused_at` on an active sequence renders as Paused. */
  pausedAt: string | null;
  className?: string;
}

const LABELS: Record<DisplayStatus, string> = {
  draft: "Draft",
  active: "Active",
  paused: "Paused",
  completed: "Finished",
};

const STATUS_CLASS: Record<DisplayStatus, string> = {
  // Yellow means not started yet.
  draft: "border-amber-300 bg-amber-50 text-amber-900",
  // Gatherer blue means underway.
  active: "border-brand bg-brand/5 text-brand-hover",
  // Paused is still underway, so it keeps the blue family in a quieter tone.
  paused: "border-brand/40 bg-white text-brand-hover",
  // Green means finished.
  completed: "border-emerald-300 bg-emerald-50 text-emerald-800",
};

/** The four user-facing states; `paused_at` splits active into active/paused. */
export function displayStatus(
  status: SequenceRow["status"],
  pausedAt: string | null,
): DisplayStatus {
  return status === "active" && pausedAt !== null ? "paused" : status;
}

/** Status pill: Draft yellow, Active/Paused brand blue, Finished green. */
export function SequenceStatusBadge({
  status,
  pausedAt,
  className,
}: SequenceStatusBadgeProps) {
  const display = displayStatus(status, pausedAt);

  return (
    <Badge
      variant="outline"
      className={cn("font-normal", STATUS_CLASS[display], className)}
    >
      {LABELS[display]}
    </Badge>
  );
}

/** The three states on the all-sequences table. */
export type ListStatus = "draft" | "active" | "finished";

const LIST_LABELS: Record<ListStatus, string> = {
  draft: "Draft",
  active: "Active",
  finished: "Finished",
};

const LIST_CLASS: Record<ListStatus, string> = {
  draft: STATUS_CLASS.draft,
  active: STATUS_CLASS.active,
  finished: STATUS_CLASS.completed,
};

/**
 * Derives the table status. A progression bar that reached its end means the
 * sequence is Finished, even if the row's stored status has not flipped yet;
 * a completed row is Finished regardless of how many steps were skipped.
 */
export function listStatus(sequence: SequenceListRow): ListStatus {
  if (sequence.status === "draft") return "draft";
  if (sequence.status === "completed" || sequence.progression.complete) {
    return "finished";
  }
  return "active";
}

/** Status pill for the all-sequences table: Draft/Active/Finished. */
export function SequenceListStatusBadge({
  sequence,
  className,
}: {
  sequence: SequenceListRow;
  className?: string;
}) {
  const status = listStatus(sequence);

  return (
    <Badge
      variant="outline"
      className={cn("font-normal", LIST_CLASS[status], className)}
    >
      {LIST_LABELS[status]}
    </Badge>
  );
}
