import {
  OPENED_FILL,
  REPLIED_FILL,
  SENT_FILL,
} from "@/components/sequences/trend-colors";
import type { DashboardView, TrendBucket } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";

/** Only every Nth bar is labelled, counted back from the current one. */
const LABEL_EVERY: Record<DashboardView, number> = {
  week: 1,
  month: 5,
  year: 3,
};

// Every view draws the same slots, one per possible bar in the longest view.
// Unused slots have no width or height, so switching views turns bars into bars
// instead of replacing them. Slots are counted back from today.
const SLOTS = 30;
const AGES = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);

const EASE =
  "duration-700 ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none";
const FADE_IN = "animate-in fade-in duration-700 motion-reduce:animate-none";
const BAR = cn(
  "w-1/3 max-w-2.5 rounded-t-[4px] transition-[height,min-height]",
  EASE,
);

/** `start` is a civil date, so it is formatted in UTC to keep the same day. */
function formatStart(
  start: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: "UTC",
  }).format(new Date(`${start}T00:00:00Z`));
}

function shortLabel(view: DashboardView, start: string): string {
  if (view === "year") return formatStart(start, { month: "short" });
  if (view === "week") return formatStart(start, { weekday: "short" });
  return formatStart(start, { month: "short", day: "numeric" });
}

function longLabel(view: DashboardView, start: string): string {
  if (view === "year") {
    return formatStart(start, { month: "long", year: "numeric" });
  }
  return formatStart(start, {
    ...(view === "week" ? { weekday: "short" as const } : {}),
    month: "short",
    day: "numeric",
  });
}

/** Whole-number axis ticks from 0 to a round value at or above `max`. */
function axisTicks(max: number): number[] {
  const rough = Math.max(1, max / 4);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  const count = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

function LegendItem({ fill, label }: { fill: string; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden="true" className={cn("size-2.5 rounded-[2px]", fill)} />
      {label}
    </li>
  );
}

/** The chart's key. The stats panel sets it on the line of its figures. */
export function TrendLegend({ className }: { className?: string }) {
  return (
    <ul className={cn("flex gap-4 text-xs text-muted-foreground", className)}>
      <LegendItem fill={SENT_FILL} label="Sent" />
      <LegendItem fill={OPENED_FILL} label="Opened" />
      <LegendItem fill={REPLIED_FILL} label="Replied" />
    </ul>
  );
}

const TOOLTIP =
  "pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-md border border-border bg-popover px-2 py-1 text-xs whitespace-nowrap text-popover-foreground";

/**
 * One bar, hovered on its own: it shows its number and the other bars dim. The
 * `after` box keeps a very short bar easy to point at.
 */
function Bar({
  fill,
  style,
  tooltip,
  align,
}: {
  fill: string;
  style: { height: string; minHeight: number };
  /** Null when there is nothing to point at. */
  tooltip: string | null;
  align: string;
}) {
  return (
    <span
      data-bar={tooltip === null ? undefined : ""}
      className={cn(
        BAR,
        fill,
        "group/bar relative group-has-[[data-bar]:hover]/chart:opacity-35",
        tooltip !== null &&
          "after:absolute after:inset-x-0 after:bottom-0 after:h-full after:min-h-3 hover:!opacity-100",
      )}
      style={style}
    >
      {tooltip !== null ? (
        <span
          aria-hidden="true"
          className={cn(TOOLTIP, "group-hover/bar:block", align)}
        >
          {tooltip}
        </span>
      ) : null}
    </span>
  );
}

interface TrendChartProps {
  view: DashboardView;
  trend: TrendBucket[];
}

export function TrendChart({ view, trend }: TrendChartProps) {
  const max = Math.max(0, ...trend.flatMap((b) => [b.sent, b.opened, b.replied]));
  const ticks = axisTicks(max);
  const top = ticks[ticks.length - 1];
  const height = (value: number) => ({
    height: `${(value / top) * 100}%`,
    minHeight: value > 0 ? 2 : 0,
  });

  return (
    <section
      aria-label="Sent, opened and replied over time"
      className="pt-2 pb-1"
    >
      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="relative h-48 shrink-0 text-xs text-muted-foreground tabular-nums"
          // As wide as the largest tick, so the digits start at the left edge.
          style={{ width: `${String(top).length}ch` }}
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className={cn(
                "absolute left-0 translate-y-1/2 leading-none transition-[bottom]",
                EASE,
                FADE_IN,
              )}
              style={{ bottom: `${(tick / top) * 100}%` }}
            >
              {tick}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-48">
            {ticks.map((tick) => (
              <div
                key={tick}
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 border-t border-border transition-[bottom]",
                  EASE,
                  FADE_IN,
                )}
                style={{ bottom: `${(tick / top) * 100}%` }}
              />
            ))}
            <ul className="group/chart relative flex h-full">
              {AGES.map((age) => {
                const index = trend.length - 1 - age;
                const bucket = trend[index];
                const summary = bucket
                  ? `${longLabel(view, bucket.start)}: ${bucket.sent} sent, ${bucket.opened} opened, ${bucket.replied} replied`
                  : undefined;
                const align =
                  index < trend.length / 4
                    ? "left-0"
                    : index >= (trend.length * 3) / 4
                      ? "right-0"
                      : "left-1/2 -translate-x-1/2";
                const bars = [
                  { fill: SENT_FILL, value: bucket?.sent ?? 0, name: "sent" },
                  { fill: OPENED_FILL, value: bucket?.opened ?? 0, name: "opened" },
                  { fill: REPLIED_FILL, value: bucket?.replied ?? 0, name: "replied" },
                ];
                return (
                  <li
                    key={age}
                    tabIndex={bucket ? 0 : undefined}
                    aria-label={summary}
                    aria-hidden={bucket ? undefined : true}
                    className={cn(
                      "group relative flex h-full min-w-0 basis-0 items-end justify-center rounded-sm outline-none transition-[flex-grow,padding,gap]",
                      EASE,
                      bucket
                        ? "grow focus-visible:ring-2 focus-visible:ring-ring"
                        : "pointer-events-none grow-0",
                      // Thirty bars leave no room for wide gaps on a phone.
                      !bucket
                        ? "gap-0 px-0"
                        : trend.length > 12
                          ? "gap-px px-px"
                          : "gap-[2px] px-[2px]",
                    )}
                  >
                    {bars.map(({ fill, value, name }) => (
                      <Bar
                        key={name}
                        fill={fill}
                        style={height(value)}
                        tooltip={
                          bucket && value > 0
                            ? `${longLabel(view, bucket.start)}: ${value} ${name}`
                            : null
                        }
                        align={align}
                      />
                    ))}
                    {bucket ? (
                      // Keyboard focus reads the whole day or month at once.
                      <span
                        aria-hidden="true"
                        className={cn(TOOLTIP, "group-focus-visible:block", align)}
                      >
                        {summary}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
          <div
            aria-hidden="true"
            className="mt-2 flex h-4 text-xs text-muted-foreground"
          >
            {AGES.map((age) => {
              const bucket = trend[trend.length - 1 - age];
              const label =
                bucket && age % LABEL_EVERY[view] === 0
                  ? shortLabel(view, bucket.start)
                  : null;
              return (
                <span
                  key={age}
                  className={cn(
                    "flex min-w-0 basis-0 justify-center whitespace-nowrap transition-[flex-grow]",
                    EASE,
                    bucket ? "grow" : "grow-0",
                  )}
                >
                  {label !== null ? (
                    <span key={label} className={FADE_IN}>
                      {label}
                    </span>
                  ) : null}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
