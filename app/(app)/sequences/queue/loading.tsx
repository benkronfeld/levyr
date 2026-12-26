import { TableSkeleton } from "@/components/common/table-skeleton";

export default function QueueLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-3">
      <span className="sr-only">Loading</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-[3.0625rem] border-b border-border pb-3">
        <div className="h-6 w-20 animate-pulse rounded bg-secondary" />
      </div>
      <TableSkeleton rows={6} columns={6} />
    </div>
  );
}
