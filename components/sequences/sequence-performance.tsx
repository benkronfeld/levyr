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

/** The four figures as the table writes them. */
function figures(metrics: SequenceMetrics): [string, string, string, string] {
  return [
    String(metrics.scheduled),
    String(metrics.sent),
    formatRate(metrics.open_rate),
    formatRate(metrics.reply_rate),
  ];
}

/** Every distinct text of each figure across the table's rows. */
export type PerformanceWidths = string[][];

export function performanceWidths(
  rows: readonly SequenceMetrics[],
): PerformanceWidths {
  const all = rows.map(figures);
  return [0, 1, 2, 3].map((index) => [
    ...new Set(all.map((row) => row[index]!)),
  ]);
}

/** A figure in a slot as wide as the longest one in its column of the table. */
function Figure({
  value,
  others = [],
  className,
}: {
  value: string;
  others?: readonly string[];
  className: string;
}) {
  return (
    <span className="grid *:col-start-1 *:row-start-1">
      <span className={className}>{value}</span>
      {others.map((other) => (
        <span key={other} aria-hidden="true" className="invisible">
          {other}
        </span>
      ))}
    </span>
  );
}

/**
 * The compact summary used by the all-sequences table: four icon + value
 * pairs for scheduled, sent, open rate, and reply rate. Each figure takes the
 * room of the longest one in the table, so the icons line up down the column.
 */
export function SequencePerformanceSummary({
  metrics,
  widths,
}: {
  metrics: SequenceMetrics;
  widths?: PerformanceWidths;
}) {
  const [scheduled, sent, opened, replied] = figures(metrics);

  return (
    <div className="flex w-max items-center gap-x-[22px] text-sm tabular-nums">
      <span title={SCHEDULED_HINT} className="inline-flex items-center gap-[9px]">
        <CalendarClockIcon
          aria-hidden="true"
          className="size-3.5 text-muted-foreground/80"
        />
        <span className="sr-only">Scheduled: </span>
        <Figure value={scheduled} others={widths?.[0]} className="text-foreground/90" />
      </span>
      <span title={SENT_HINT} className="inline-flex items-center gap-[9px]">
        <SendIcon aria-hidden="true" className="size-3.5 text-muted-foreground/80" />
        <span className="sr-only">Sent: </span>
        <Figure value={sent} others={widths?.[1]} className="text-foreground/90" />
      </span>
      <span title={OPEN_HINT} className="inline-flex items-center gap-[9px]">
        <MailOpenIcon aria-hidden="true" className="size-3.5 text-muted-foreground/80" />
        <span className="sr-only">Open rate: </span>
        <Figure value={opened} others={widths?.[2]} className={rateToneClass(metrics.open_rate)} />
      </span>
      <span title={REPLY_HINT} className="inline-flex items-center gap-[9px]">
        <ReplyIcon aria-hidden="true" className="-mx-px size-3.5 text-muted-foreground/80" />
        <span className="sr-only">Reply rate: </span>
        <Figure value={replied} others={widths?.[3]} className={rateToneClass(metrics.reply_rate)} />
      </span>
    </div>
  );
}
