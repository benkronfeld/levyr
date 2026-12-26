"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PAGE_SIZE_OPTIONS,
  isPageSizeOption,
} from "@/lib/pagination";
import { rememberPageSize } from "@/lib/pagination-preference-client";

interface PageSizeSelectProps {
  pageSize: number;
  onPageSizeChange: (pageSize: number) => void;
  /** A table with its own sizes passes them here and remembers its own choice. */
  options?: readonly number[];
}

/**
 * The table footer's per-page picker. Choosing a size remembers it in the
 * browser cookie, so the next table (and a later visit) opens with the same
 * size. Sizes outside the shared set are left to the table to remember.
 */
export function PageSizeSelect({
  pageSize,
  onPageSizeChange,
  options = PAGE_SIZE_OPTIONS,
}: PageSizeSelectProps) {
  return (
    <Select
      value={String(pageSize)}
      onValueChange={(value) => {
        const next = Number(value);
        if (!options.includes(next)) return;
        if (isPageSizeOption(next)) rememberPageSize(next);
        onPageSizeChange(next);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label="Rows per page"
        className="w-[8.75rem] bg-card"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((size) => (
          <SelectItem key={size} value={String(size)}>
            {size} per page
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
