import {
  CalendarClockIcon,
  MailOpenIcon,
  ReplyIcon,
  SendIcon,
} from "lucide-react";
import { formatRate, rateToneClass } from "@/lib/sequences/format";
import type { SequenceMetrics } from "@/lib/sequences/types";

const SCHEDULED_HINT = "Messages waiting in the current queue.";
const SENT_HINT = "Messages the sending engine has delivered.";
const OPEN_HINT =
  "Sent messages with at least one open, divided by sent messages.";
const REPLY_HINT =
  "Enrollments that replied, divided by enrollments that received a message.";

/**
 * The compact summary used by the all-sequences table: four icon + value
 * pairs for scheduled, sent, open rate, and reply rate. Nothing is padded to a
 * column width, so every icon-to-value and value-to-icon space is the same.
 */
export function SequencePerformanceSummary({
  metrics,
}: {
  metrics: SequenceMetrics;
}) {
  return (
    <div className="flex w-max items-center gap-x-[15px] text-sm tabular-nums">
      <span title={SCHEDULED_HINT} className="inline-flex items-center gap-1.5">
        <CalendarClockIcon
          aria-hidden="true"
          className="size-3.5 text-muted-foreground/80"
        />
        <span className="sr-only">Scheduled: </span>
        <span className="text-foreground/90">{metrics.scheduled}</span>
      </span>
      <span title={SENT_HINT} className="inline-flex items-center gap-1.5">
        <SendIcon aria-hidden="true" className="size-3.5 text-muted-foreground/80" />
        <span className="sr-only">Sent: </span>
        <span className="text-foreground/90">{metrics.sent}</span>
      </span>
      <span title={OPEN_HINT} className="inline-flex items-center gap-1.5">
        <MailOpenIcon aria-hidden="true" className="size-3.5 text-muted-foreground/80" />
        <span className="sr-only">Open rate: </span>
        <span className={rateToneClass(metrics.open_rate)}>{formatRate(metrics.open_rate)}</span>
      </span>
      <span title={REPLY_HINT} className="inline-flex items-center gap-1.5">
        <ReplyIcon aria-hidden="true" className="-mx-px size-3.5 text-muted-foreground/80" />
        <span className="sr-only">Reply rate: </span>
        <span className={rateToneClass(metrics.reply_rate)}>{formatRate(metrics.reply_rate)}</span>
      </span>
    </div>
  );
}
