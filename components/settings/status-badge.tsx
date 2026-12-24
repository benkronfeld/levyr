import { cn } from "@/lib/utils";
import type { MailboxStatus } from "@/lib/gmail/types";

const STATUS_CLASS: Record<MailboxStatus, string> = {
  // A connected mailbox is working, so it carries the white brand accent;
  // green is reserved for finished work.
  active: "bg-brand text-black",
  paused: "bg-amber-200 text-black",
  disconnected: "bg-muted text-foreground",
};

interface MailboxStatusBadgeProps {
  status: MailboxStatus;
}

/** Status pill: active white brand, paused amber, disconnected gray. */
export function MailboxStatusBadge({ status }: MailboxStatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex rounded-sm px-2 py-0.5 text-xs font-medium capitalize",
        STATUS_CLASS[status],
      )}
    >
      {status}
    </span>
  );
}
