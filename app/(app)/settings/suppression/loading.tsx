import { TableSkeleton } from "@/components/common/table-skeleton";

export default function SuppressionLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="mx-auto flex w-full max-w-3xl flex-col gap-3"
    >
      <span className="sr-only">Loading</span>
      <div className="flex flex-wrap items-center gap-3 border-b border-border pb-3">
        <div className="h-6 w-32 animate-pulse rounded bg-secondary" />
        <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
          <div className="h-9 w-full animate-pulse rounded bg-secondary sm:w-64 lg:w-72" />
          <div className="h-9 w-28 shrink-0 animate-pulse rounded bg-secondary" />
        </div>
      </div>
      <TableSkeleton rows={6} columns={4} />
    </div>
  );
}
