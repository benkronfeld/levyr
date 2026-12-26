import { PeriodControls } from "@/components/dashboard/period-controls";
import { TrendChart } from "@/components/sequences/trend-chart";
import {
  OPENED_FILL,
  REPLIED_FILL,
  SENT_FILL,
} from "@/components/sequences/trend-colors";
import type { DashboardData, DashboardView } from "@/lib/dashboard/types";
import { formatRate } from "@/lib/sequences/format";
import { cn } from "@/lib/utils";

const PERIOD_LABEL: Record<DashboardView, string> = {
  week: "Past 7 days",
  month: "Past 30 days",
  year: "Past 12 months",
};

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
  const { view, mailboxId, period } = data;

  return (
    <section aria-label="Outreach statistics" className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-medium">{PERIOD_LABEL[view]}</h2>
        <PeriodControls
          view={view}
          mailboxId={mailboxId}
          mailboxes={data.mailboxes}
          basePath="/sequences"
        />
      </div>

      <dl className="grid grid-cols-3 gap-x-6 gap-y-3 py-4 sm:flex sm:flex-wrap sm:justify-between lg:w-1/2">
        <Stat label="Emails sent" value={period.sent} fill={SENT_FILL} />
        <Stat label="Emails opened" value={period.opened} fill={OPENED_FILL} />
        <Stat label="Replied" value={period.replied} fill={REPLIED_FILL} />
        <Stat label="Open rate" value={formatRate(period.openRate)} />
        <Stat label="Reply rate" value={formatRate(period.replyRate)} />
      </dl>

      <TrendChart view={view} trend={data.trend} />
    </section>
  );
}
