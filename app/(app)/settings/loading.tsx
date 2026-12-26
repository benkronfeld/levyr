import { TableSkeleton } from "@/components/common/table-skeleton";

export default function SettingsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="mx-auto flex w-full max-w-3xl flex-col gap-4"
    >
      <span className="sr-only">Loading</span>
      <div className="flex flex-wrap items-center gap-3 min-h-[3.0625rem] border-b border-border pb-3">
        <div className="h-6 w-24 animate-pulse rounded bg-secondary" />
        <div className="ml-auto h-9 w-36 animate-pulse rounded bg-secondary" />
        <div className="h-9 w-28 animate-pulse rounded bg-secondary" />
      </div>
      <TableSkeleton rows={3} columns={5} />
    </div>
  );
}
