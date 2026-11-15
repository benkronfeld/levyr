import { TableSkeleton } from "@/components/common/table-skeleton";

export default function CompaniesLoading() {
  return (
    <div className="mx-auto w-full max-w-[90rem]">
      <TableSkeleton rows={6} columns={5} />
    </div>
  );
}
