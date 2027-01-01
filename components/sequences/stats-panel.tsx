import { PeriodControls } from "@/components/dashboard/period-controls";
import {
  TrendChart,
  TrendLegend,
} from "@/components/sequences/trend-chart";
import {
  OPENED_FILL,
  REPLIED_FILL,
  SENT_FILL,
} from "@/components/sequences/trend-colors";
import type { DashboardData } from "@/lib/dashboard/types";
import { formatRate } from "@/lib/sequences/format";
import { cn } from "@/lib/utils";

function Stat({
  label,
  value,
  fill,
}: {
  label: string;
  value: string | number;
  /** The colour of this figure's bar in the chart. */
  fill?: string;
}) {
  return (
    <div className="whitespace-nowrap">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {fill ? (
          <span aria-hidden="true" className={cn("size-2.5 rounded-[2px]", fill)} />
        ) : null}
        {label}
      </dt>
      <dd className="mt-1 text-xl font-medium tracking-tight tabular-nums">
        {value}
      </dd>
    </div>
  );
}

/** The period's outreach numbers and their trend. */
export function StatsPanel({ data }: { data: DashboardData }) {
  const { view, period } = data;

  return (
    <section aria-label="Outreach statistics" className="mb-6">
      <PeriodControls view={view} basePath="/sequences" />

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4">
        <dl className="grid grow grid-cols-3 gap-x-6 gap-y-3 sm:flex sm:flex-wrap sm:justify-between lg:w-[max(50%,calc(75%-172px))] lg:grow-0">
          <Stat label="Emails sent" value={period.sent} fill={SENT_FILL} />
          <Stat label="Emails opened" value={period.opened} fill={OPENED_FILL} />
          <Stat label="Replied" value={period.replied} fill={REPLIED_FILL} />
          <Stat label="Open rate" value={formatRate(period.openRate)} />
          <Stat label="Reply rate" value={formatRate(period.replyRate)} />
        </dl>
        {/* On the same line as the figures' labels. */}
        <TrendLegend className="ml-auto" />
      </div>

      <TrendChart view={view} trend={data.trend} />
    </section>
  );
}
