"use client";

import Link from "next/link";
import { Fragment, useState } from "react";

import type { DashboardView } from "@/lib/dashboard/types";
import { useSlidingPill } from "@/lib/use-sliding-pill";

const VIEWS: { value: DashboardView; days: number }[] = [
  { value: "week", days: 7 },
  { value: "month", days: 30 },
  { value: "year", days: 365 },
];

function periodHref(basePath: string, view: DashboardView): string {
  return `${basePath}?${new URLSearchParams({ view }).toString()}`;
}

/** Everything but the pill's strip, with room left for focus rings. */
function around(pill: { left: number; width: number } | null): string {
  const left = pill?.left ?? 0;
  const right = left + (pill?.width ?? 0);
  return `polygon(-4px -4px, ${left}px -4px, ${left}px calc(100% + 4px), ${right}px calc(100% + 4px), ${right}px -4px, calc(100% + 4px) -4px, calc(100% + 4px) calc(100% + 4px), -4px calc(100% + 4px))`;
}

interface PeriodControlsProps {
  view: DashboardView;
  basePath: string;
}

/**
 * The "Past 7 / 30 / 365 days" heading, whose numbers pick the period. The
 * chosen number's purple is a second copy of the numbers clipped to it, so the
 * colour slides from one to the next.
 */
export function PeriodControls({ view, basePath }: PeriodControlsProps) {
  // A click moves the pill before the new figures arrive, so the slide starts
  // at once. The loaded view takes over again as soon as it changes.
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
      <h2 className="text-base font-medium whitespace-nowrap">
        Past{" "}
        <span className="relative inline-flex">
          {/* The white numbers, cut away where the purple copy shows, or
              their edges would fringe it. */}
          <span
            className="flex transition-[clip-path] duration-200 ease-out motion-reduce:transition-none"
            style={{ clipPath: around(pill) }}
          >
            {VIEWS.map((option, index) => (
              <Fragment key={option.value}>
                {index > 0 ? <span aria-hidden="true">/</span> : null}
                <Link
                  ref={(element) => {
                    tabRefs.current[index] = element;
                  }}
                  href={periodHref(basePath, option.value)}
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
                  className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {option.days}
                </Link>
              </Fragment>
            ))}
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex text-[#6d4aff] transition-[clip-path] duration-200 ease-out motion-reduce:transition-none"
            style={{
              clipPath:
                pill === null
                  ? "inset(0 100% 0 0)"
                  : `inset(0 calc(100% - ${pill.left + pill.width}px) 0 ${pill.left}px)`,
            }}
          >
            {VIEWS.map((option, index) => (
              <Fragment key={option.value}>
                {/* Holds its place without painting over the white one. */}
                {index > 0 ? <span className="invisible">/</span> : null}
                <span>{option.days}</span>
              </Fragment>
            ))}
          </span>
        </span>{" "}
        days
      </h2>
  );
}
