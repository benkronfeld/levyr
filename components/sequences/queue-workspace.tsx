"use client";

import { useMemo, useState } from "react";

import { DataTable } from "@/components/common/data-table";
import { queueColumns } from "@/components/sequences/queue-columns";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import type { QueueData } from "@/lib/sequences/queue-types";

const EMPTY_TITLE = "Nothing waiting to send.";

export function QueueWorkspace({ rows, timeZone }: QueueData) {
  const [page, setPage] = useState(1);


  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / DEFAULT_PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleRows = useMemo(
    () => rows.slice((safePage - 1) * DEFAULT_PAGE_SIZE, safePage * DEFAULT_PAGE_SIZE),
    [rows, safePage],
  );

  const columns = useMemo(() => queueColumns(timeZone), [timeZone]);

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
          pageSize={DEFAULT_PAGE_SIZE}
          total={total}
          onPageChange={setPage}
          emptyMessage={EMPTY_TITLE}
          getRowId={(row) => row.id}
        />
      )}
    </div>
  );
}
