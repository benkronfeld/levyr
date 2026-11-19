import {
  CalendarClockIcon,
  MailOpenIcon,
  ReplyIcon,
  SendIcon,
} from "lucide-react";
import { formatRate } from "@/lib/sequences/format";
import type { SequenceMetrics } from "@/lib/sequences/types";

const SCHEDULED_HINT = "Messages waiting in the current queue.";
const SENT_HINT = "Messages the sending engine has delivered.";
const OPEN_HINT =
  "Sent messages with at least one open, divided by sent messages.";
const REPLY_HINT =
  "Enrollments that replied, divided by enrollments that received a message.";

/**
 * The compact summary used by the all-sequences table: four icon + value
 * pairs for scheduled, sent, open rate, and reply rate.
 */
export function SequencePerformanceSummary({
  metrics,
}: {
  metrics: SequenceMetrics;
}) {
  return (
    <div className="flex min-w-[9rem] flex-wrap items-center gap-x-3 gap-y-1">
      <span title={SCHEDULED_HINT} className="inline-flex items-center gap-1">
        <CalendarClockIcon
          aria-hidden="true"
          className="size-3.5 text-gray-400"
        />
        <span className="sr-only">Scheduled: </span>
        <span className="tabular-nums text-sm text-gray-700">
          {metrics.scheduled}
        </span>
      </span>
      <span title={SENT_HINT} className="inline-flex items-center gap-1">
        <SendIcon aria-hidden="true" className="size-3.5 text-gray-400" />
        <span className="sr-only">Sent: </span>
        <span className="tabular-nums text-sm text-gray-700">
          {metrics.sent}
        </span>
      </span>
      <span title={OPEN_HINT} className="inline-flex items-center gap-1">
        <MailOpenIcon aria-hidden="true" className="size-3.5 text-gray-400" />
        <span className="sr-only">Open rate: </span>
        <span className="tabular-nums text-sm text-gray-700">
          {formatRate(metrics.open_rate)}
        </span>
      </span>
      <span title={REPLY_HINT} className="inline-flex items-center gap-1">
        <ReplyIcon aria-hidden="true" className="size-3.5 text-gray-400" />
        <span className="sr-only">Reply rate: </span>
        <span className="tabular-nums text-sm text-gray-700">
          {formatRate(metrics.reply_rate)}
        </span>
      </span>
    </div>
  );
}

interface SequencePerformanceProps {
  metrics: SequenceMetrics;
  activeEnrollments: number;
  totalEnrollments: number;
}

interface StatProps {
  label: string;
  value: string;
  hint?: string;
}

function Stat({ label, value, hint }: StatProps) {
  return (
    <div title={hint}>
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">
        {label}
      </dt>
      <dd className="mt-1 text-xl font-medium tracking-tight text-black tabular-nums">
        {value}
      </dd>
    </div>
  );
}

/** The detail page's performance card. */
export function SequencePerformance({
  metrics,
  activeEnrollments,
  totalEnrollments,
}: SequencePerformanceProps) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="text-sm font-medium text-black">Performance</h2>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Stat label="Scheduled" value={String(metrics.scheduled)} hint={SCHEDULED_HINT} />
        <Stat label="Sent" value={String(metrics.sent)} hint={SENT_HINT} />
        <Stat
          label="Open rate"
          value={formatRate(metrics.open_rate)}
          hint={OPEN_HINT}
        />
        <Stat
          label="Reply rate"
          value={formatRate(metrics.reply_rate)}
          hint={REPLY_HINT}
        />
        <Stat label="Active enrollments" value={String(activeEnrollments)} />
        <Stat label="Total enrollments" value={String(totalEnrollments)} />
      </dl>
    </section>
  );
}
