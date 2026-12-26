import { TableSkeleton } from "@/components/common/table-skeleton";

export default function CompaniesLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex min-w-0 flex-col gap-3">
      <span className="sr-only">Loading</span>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-[3.0625rem] border-b border-border pb-3">
      <div className="flex items-baseline gap-2">
        <div className="h-6 w-28 animate-pulse rounded bg-secondary" />
        <div className="h-4 w-40 animate-pulse rounded bg-secondary" />
      </div>
      <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
        <div className="h-9 w-full animate-pulse rounded bg-secondary sm:w-64 lg:w-72" />
        <div className="h-9 w-32 shrink-0 animate-pulse rounded bg-secondary" />
      </div>
    </div>
      <TableSkeleton rows={6} columns={7} />
    </div>
  );
}
