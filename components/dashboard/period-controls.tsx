"use client";

import Link from "next/link";
import { useState } from "react";

import type { DashboardView } from "@/lib/dashboard/types";
import { useSlidingPill } from "@/lib/use-sliding-pill";
import { cn } from "@/lib/utils";

const VIEWS: { value: DashboardView; days: number }[] = [
  { value: "week", days: 7 },
  { value: "month", days: 30 },
  { value: "year", days: 365 },
];

function periodHref(basePath: string, view: DashboardView): string {
  return `${basePath}?${new URLSearchParams({ view }).toString()}`;
}

interface PeriodControlsProps {
  view: DashboardView;
  basePath: string;
}

/**
 * The "Past 7 30 365 days" heading. The three periods sit in one switch with
 * the chosen one filled, so it is plain that they can be changed.
 */
export function PeriodControls({ view, basePath }: PeriodControlsProps) {
  // The fill moves on the click, before the new figures arrive. The loaded
  // view takes over again as soon as it changes.
  const [clickedView, setClickedView] = useState<DashboardView | null>(null);
  const [loadedView, setLoadedView] = useState(view);
  if (loadedView !== view) {
    setLoadedView(view);
    setClickedView(null);
  }
  const activeView = clickedView ?? view;
  const { pill, tabRefs } = useSlidingPill(
    VIEWS.findIndex((option) => option.value === activeView),
  );

  return (
    <h2 className="flex items-center gap-2 text-base font-medium whitespace-nowrap">
      Past
      <span className="relative inline-flex rounded-lg bg-secondary text-sm tabular-nums">
        {pill !== null ? (
          <span
            aria-hidden="true"
            className="absolute inset-y-0 rounded-lg bg-[#6d4aff] transition-[left,width] duration-200 ease-out motion-reduce:transition-none"
            style={pill}
          />
        ) : null}
        {VIEWS.map((option, index) => (
          <Link
            key={option.value}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            href={periodHref(basePath, option.value)}
            prefetch={true}
            scroll={false}
            onClick={(event) => {
              // Modifier clicks open a new tab and never navigate here.
              if (
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                event.button !== 0
              ) {
                return;
              }
              setClickedView(option.value);
            }}
            aria-label={`Past ${option.days} days`}
            aria-current={activeView === option.value ? "true" : undefined}
            className={cn(
              "relative rounded-lg px-2.5 py-1 text-center transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              activeView === option.value
                ? // Filled by itself until the sliding fill is measured.
                  cn("text-white", pill === null && "bg-[#6d4aff]")
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.days}
          </Link>
        ))}
      </span>
      days
    </h2>
  );
}
