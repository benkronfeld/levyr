import { TableSkeleton } from "@/components/common/table-skeleton";

export default function LeadsLoading() {
  return (
    <div className="mx-auto w-full max-w-[90rem]">
      <div className="md:grid md:grid-cols-[12rem_minmax(0,1fr)] md:gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
        <div className="hidden md:block">
          <TableSkeleton rows={6} columns={1} />
        </div>
        <div className="min-w-0 space-y-4">
          <div className="h-7 w-32 animate-pulse rounded bg-gray-100" />
          <div className="h-9 w-full animate-pulse rounded bg-gray-100" />
          <TableSkeleton rows={6} columns={7} />
        </div>
      </div>
    </div>
  );
}
