import { TableSkeleton } from "@/components/common/table-skeleton";

export default function SettingsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="mx-auto flex w-full max-w-3xl flex-col gap-4"
    >
      <span className="sr-only">Loading</span>
      <div className="flex flex-wrap items-center gap-3 border-b border-border pb-3">
        <div className="h-6 w-24 animate-pulse rounded bg-secondary" />
        <div className="ml-auto h-9 w-36 animate-pulse rounded bg-secondary" />
      </div>
      <div className="h-4 w-2/3 animate-pulse rounded bg-secondary" />
      <TableSkeleton rows={3} columns={5} />
      <div className="h-32 animate-pulse rounded-lg bg-secondary" />
    </div>
  );
}
