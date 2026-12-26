"use client";

import { useMemo, useState, useSyncExternalStore } from "react";

import { DataTable } from "@/components/common/data-table";
import { queueColumns } from "@/components/sequences/queue-columns";
import { DEFAULT_PAGE_SIZE, isPageSizeOption } from "@/lib/pagination";
import {
  getPageSizeServerSnapshot,
  getPageSizeSnapshot,
  rememberPageSize,
  subscribeToPageSize,
} from "@/lib/pagination-preference-client";
import type { QueueData } from "@/lib/sequences/queue-types";

const EMPTY_TITLE = "Nothing waiting to send.";

export function QueueWorkspace({ rows, timeZone }: QueueData) {
  const [page, setPage] = useState(1);

  // The footer picker writes a cookie; this table subscribes so it follows a
  // choice made on another table without a remount or an effect.
  const rememberedPageSize = useSyncExternalStore(
    subscribeToPageSize,
    getPageSizeSnapshot,
    getPageSizeServerSnapshot,
  );
  const pageSize = rememberedPageSize ?? DEFAULT_PAGE_SIZE;

  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pageCount);
  const visibleRows = useMemo(
    () => rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [rows, safePage, pageSize],
  );

  const columns = useMemo(() => queueColumns(timeZone), [timeZone]);

  function handlePageSizeChange(next: number) {
    if (!isPageSizeOption(next)) return;
    rememberPageSize(next);
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-[3.0625rem] border-b border-border pb-3">
        <h1 className="text-lg font-medium tracking-tight text-foreground">
          Queue
        </h1>
      </div>

      {total === 0 ? (
        <p className="py-12 text-center text-sm font-medium text-foreground">
          {EMPTY_TITLE}
        </p>
      ) : (
        <DataTable
          columns={columns}
          data={visibleRows}
          page={safePage}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={handlePageSizeChange}
          emptyMessage={EMPTY_TITLE}
          getRowId={(row) => row.id}
        />
      )}
    </div>
  );
}
