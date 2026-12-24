"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

interface SequenceTab {
  label: string;
  /** Path segment after `/sequences/{id}`; empty for the Overview tab. */
  segment: string;
}

const TABS: SequenceTab[] = [
  { label: "Overview", segment: "" },
  { label: "Performance", segment: "performance" },
  { label: "Engagement", segment: "engagement" },
];

function normalize(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

/**
 * Section navigation for one sequence. Every tab is a real route so it can be
 * bookmarked, opened in a new tab, and share the server page's data flow.
 */
export function SequenceTabs({ sequenceId }: { sequenceId: string }) {
  const pathname = normalize(usePathname());
  const base = `/sequences/${sequenceId}`;

  return (
    <nav aria-label="Sequence sections" className="-mt-1 border-b border-border">
      <ul className="flex flex-wrap gap-1">
        {TABS.map((tab) => {
          const href = tab.segment === "" ? base : `${base}/${tab.segment}`;
          const active = pathname === normalize(href);

          return (
            <li key={tab.label}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-block whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                  active
                    ? "border-brand font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:border-muted-foreground/50 hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
