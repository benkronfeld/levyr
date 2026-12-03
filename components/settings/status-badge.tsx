import { cn } from "@/lib/utils";
import type { MailboxStatus } from "@/lib/gmail/types";

const STATUS_CLASS: Record<MailboxStatus, string> = {
  // A connected mailbox is working, so it carries the Gatherer blue; green is
  // reserved for finished work.
  active: "bg-brand-soft text-black",
  paused: "bg-amber-200 text-black",
  disconnected: "bg-gray-200 text-black",
};

interface MailboxStatusBadgeProps {
  status: MailboxStatus;
}

/** Status pill: active brand blue, paused amber, disconnected gray. */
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
