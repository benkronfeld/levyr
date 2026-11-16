import { Badge } from "@/components/ui/badge";
import type { SequenceRow } from "@/lib/sequences/types";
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
  completed: "Completed",
};

const STATUS_CLASS: Record<DisplayStatus, string> = {
  draft: "border-gray-300 bg-gray-100 text-gray-700",
  active: "border-brand bg-brand/5 text-brand-hover",
  paused: "border-amber-300 bg-amber-50 text-amber-900",
  completed: "border-gray-300 bg-gray-100 text-gray-700",
};

/** The four user-facing states; `paused_at` splits active into active/paused. */
export function displayStatus(
  status: SequenceRow["status"],
  pausedAt: string | null,
): DisplayStatus {
  return status === "active" && pausedAt !== null ? "paused" : status;
}

/** Status pill: Draft/Completed gray, Active brand blue, Paused amber. */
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
