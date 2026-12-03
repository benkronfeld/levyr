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
}

/**
 * The table footer's per-page picker. Choosing a size remembers it in the
 * browser cookie, so the next table (and a later visit) opens with the same
 * size.
 */
export function PageSizeSelect({
  pageSize,
  onPageSizeChange,
}: PageSizeSelectProps) {
  return (
    <Select
      value={String(pageSize)}
      onValueChange={(value) => {
        const next = Number(value);
        if (!isPageSizeOption(next)) return;
        rememberPageSize(next);
        onPageSizeChange(next);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label="Rows per page"
        className="w-[8.75rem] bg-white"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PAGE_SIZE_OPTIONS.map((size) => (
          <SelectItem key={size} value={String(size)}>
            {size} per page
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
