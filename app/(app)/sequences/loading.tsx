import { TableSkeleton } from "@/components/common/table-skeleton";

export default function SequencesLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="flex flex-col gap-3"
    >
      <span className="sr-only">Loading</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-200 pb-3">
        <div className="h-6 w-28 animate-pulse rounded bg-gray-100" />
        <div className="ml-auto h-9 w-32 shrink-0 animate-pulse rounded bg-gray-100" />
      </div>
      <TableSkeleton rows={6} columns={6} />
    </div>
  );
}
