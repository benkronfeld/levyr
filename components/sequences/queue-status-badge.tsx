import { Badge } from "@/components/ui/badge";
import type { QueueState } from "@/lib/sequences/queue-types";
import { cn } from "@/lib/utils";

const LABELS: Record<QueueState, string> = {
  upcoming: "Upcoming",
  due: "Due",
  held: "Held",
  blocked: "Blocked",
  sending: "Sending",
  failed: "Failed",
};

// Outlined, never filled (Ben, 2026-12-31).
const STATE_CLASS: Record<QueueState, string> = {
  // Amber means not started yet.
  upcoming: "border-amber-400/60 text-amber-300",
  // The white brand accent means underway.
  due: "border-foreground/60 text-foreground",
  sending: "border-foreground/60 text-foreground",
  // Waiting, like paused: the brand family in a quieter tone.
  held: "border-brand-soft/60 text-brand-soft",
  // Neutral gray for unavailable and failed states.
  blocked: "border-border text-muted-foreground",
  failed: "border-border text-muted-foreground",
};

export function QueueStatusBadge({ state }: { state: QueueState }) {
  return (
    <Badge variant="outline" className={cn("border py-0 text-xs/[18px]", STATE_CLASS[state])}>
      {LABELS[state]}
    </Badge>
  );
}
