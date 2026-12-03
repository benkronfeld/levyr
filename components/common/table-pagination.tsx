"use client";

import { PageSizeSelect } from "@/components/common/page-size-select";
import { Button } from "@/components/ui/button";

interface TablePaginationProps {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

export function TablePagination({
  page,
  pageCount,
  total,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: TablePaginationProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-gray-600">
      <div className="flex flex-wrap items-center gap-2">
        <PageSizeSelect
          pageSize={pageSize}
          onPageSizeChange={onPageSizeChange}
        />
        <p aria-live="polite" aria-atomic="true" className="tabular-nums">
          Page {page} of {pageCount} <span aria-hidden="true">·</span> {total}{" "}
          total
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
        >
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= pageCount}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
