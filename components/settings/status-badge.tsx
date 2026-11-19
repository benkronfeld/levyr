import { cn } from "@/lib/utils";
import type { MailboxStatus } from "@/lib/gmail/types";

const STATUS_CLASS: Record<MailboxStatus, string> = {
  // A connected mailbox is working, so it carries the Gatherer blue; green is
  // reserved for finished work.
  active: "border-brand bg-brand/5 text-brand-hover",
  paused: "border-amber-300 bg-amber-50 text-amber-900",
  disconnected: "border-gray-300 bg-gray-100 text-gray-700",
};

interface MailboxStatusBadgeProps {
  status: MailboxStatus;
}

/** Status pill: active brand blue, paused amber, disconnected gray. */
export function MailboxStatusBadge({ status }: MailboxStatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium capitalize",
        STATUS_CLASS[status],
      )}
    >
      {status}
    </span>
  );
}
