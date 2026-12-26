"use client";

import { usePathname } from "next/navigation";

import { TableSkeleton } from "@/components/common/table-skeleton";

export default function SequencesLoading() {
  // This boundary also covers child routes while their own layouts load (the
  // sequence detail, for one), so only the list itself gets the stats strip.
  const isList = usePathname() === "/sequences";

  return (
    <div
      role="status"
      aria-label="Loading"
      className="flex flex-col gap-3"
    >
      <span className="sr-only">Loading</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-[3.0625rem] border-b border-border pb-3">
        <div className="h-6 w-28 animate-pulse rounded bg-secondary" />
        <div className="ml-auto h-9 w-32 shrink-0 animate-pulse rounded bg-secondary" />
      </div>
      {isList ? (
        <div className="flex flex-wrap justify-between gap-x-6 gap-y-3 py-4 lg:w-1/2">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index}>
              <div className="h-4 w-20 animate-pulse rounded bg-secondary" />
              <div className="mt-1 h-7 w-12 animate-pulse rounded bg-secondary" />
            </div>
          ))}
        </div>
      ) : null}
      {isList ? (
        <div className="mb-6 h-60 animate-pulse rounded-lg bg-card" />
      ) : null}
      <TableSkeleton rows={6} columns={6} />
    </div>
  );
}
