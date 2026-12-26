import { TableSkeleton } from "@/components/common/table-skeleton";

/** Shown until the tab's demo data has loaded. */
export function DemoLoading() {
  return <TableSkeleton />;
}
