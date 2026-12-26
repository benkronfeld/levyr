"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { DashboardData, DashboardView } from "@/lib/dashboard/types";
import { useSlidingPill } from "@/lib/use-sliding-pill";
import { cn } from "@/lib/utils";

const VIEWS: { value: DashboardView; label: string }[] = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];

const ALL_MAILBOXES = "all";

function periodHref(
  basePath: string,
  view: DashboardView,
  mailboxId: string | null,
): string {
  const params = new URLSearchParams({ view });
  if (mailboxId !== null) params.set("mailbox", mailboxId);
  return `${basePath}?${params.toString()}`;
}

type PeriodControlsProps = Pick<
  DashboardData,
  "view" | "mailboxId" | "mailboxes"
> & { basePath: string };

export function PeriodControls({
  view,
  mailboxId,
  mailboxes,
  basePath,
}: PeriodControlsProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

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
    <div
      aria-busy={pending}
      className={cn(
        "flex flex-wrap items-center gap-2 transition-opacity",
        pending && "opacity-60",
      )}
    >
      <nav aria-label="Period" className="rounded-lg bg-secondary p-1">
        <ul className="relative grid grid-flow-col auto-cols-fr gap-1">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 rounded-md bg-foreground shadow-sm transition-all duration-200 ease-out motion-reduce:transition-none"
            style={{
              width: pill?.width ?? 0,
              transform: `translateX(${pill?.left ?? 0}px)`,
              opacity: pill === null ? 0 : 1,
            }}
          />
          {VIEWS.map((option, index) => (
            <li key={option.value}>
              <Link
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                href={periodHref(basePath, option.value, mailboxId)}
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
                aria-current={activeView === option.value ? "true" : undefined}
                className={cn(
                  "relative z-10 flex h-8 items-center justify-center rounded-md px-2.5 text-sm whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none md:text-[13px]",
                  activeView === option.value
                    ? "font-medium text-black"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Select
        value={mailboxId ?? ALL_MAILBOXES}
        onValueChange={(value) =>
          startTransition(() => {
            router.push(
              periodHref(
                basePath,
                activeView,
                value === ALL_MAILBOXES ? null : value,
              ),
              { scroll: false },
            );
          })
        }
      >
        <SelectTrigger aria-label="Mailbox" className="max-w-64">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_MAILBOXES}>All mailboxes</SelectItem>
          {mailboxes.map((mailbox) => (
            <SelectItem key={mailbox.id} value={mailbox.id}>
              {mailbox.address}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
