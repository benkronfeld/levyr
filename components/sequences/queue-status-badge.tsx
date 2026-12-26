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

const STATE_CLASS: Record<QueueState, string> = {
  // Amber means not started yet.
  upcoming: "bg-amber-200 text-black",
  // The white brand accent means underway.
  due: "bg-brand text-black",
  sending: "bg-brand text-black",
  // Waiting, like paused: the brand family in a quieter tone.
  held: "bg-brand-soft text-black",
  // Neutral gray for unavailable and failed states.
  blocked: "bg-muted text-foreground",
  failed: "bg-muted text-foreground",
};

export function QueueStatusBadge({ state }: { state: QueueState }) {
  return (
    <Badge variant="outline" className={cn("font-normal", STATE_CLASS[state])}>
      {LABELS[state]}
    </Badge>
  );
}
