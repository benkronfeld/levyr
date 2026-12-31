"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { PlusIcon } from "lucide-react";

import { DataTable } from "@/components/common/data-table";
import { sequenceColumns } from "@/components/sequences/sequence-columns";
import { Button } from "@/components/ui/button";
import { SEQUENCE_PAGE_SIZE } from "@/lib/pagination";
import type { SequenceListRow } from "@/lib/sequences/types";

interface SequencesWorkspaceProps {
  sequences: SequenceListRow[];
  /** Server-rendered totals, shown between the page header and the table. */
  overview?: ReactNode;
}

export function SequencesWorkspace({
  sequences,
  overview,
}: SequencesWorkspaceProps) {
  const [page, setPage] = useState(1);
  const total = sequences.length;
  const pageCount = Math.max(1, Math.ceil(total / SEQUENCE_PAGE_SIZE));
  // Deleting the last row of the final page leaves `page` past the end; clamp
  // the rendered page instead of trying to keep the state in lockstep.
  const safePage = Math.min(page, pageCount);
  const visibleRows = useMemo(
    () => sequences.slice((safePage - 1) * SEQUENCE_PAGE_SIZE, safePage * SEQUENCE_PAGE_SIZE),
    [sequences, safePage],
  );

  const columns = useMemo(() => sequenceColumns(), []);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-[3.0625rem] border-b border-border pb-3">
        <h1 className="text-lg font-medium tracking-tight text-foreground">
          Signals
        </h1>
        {/* The padding makes the visible space beside the icon and the label even. */}
        <Button
          asChild
          variant="brand"
          className="ml-auto shrink-0 has-[>svg]:pr-[13.33px] has-[>svg]:pl-[10.67px]"
        >
          <Link href="/sequences/new" prefetch={true}>
            <PlusIcon aria-hidden="true" />
            New signal
          </Link>
        </Button>
      </div>

      {overview}

      {/* Name takes the spare width. Every other column shrinks to its widest
          item, so that item has the same margin on both sides. Columns 2 to 5
          (Status to Performance) get 20px margins. A click anywhere on a row
          opens the signal, where Pause, Edit and Delete are. Rows are 53px tall
          (Ben, 2026-12-31 screenshot), whatever their contents. */}
      <div
        onClick={(event) => {
          const target = event.target as HTMLElement;
          if (target.closest("a, button")) return;
          target.closest("tbody tr")?.querySelector("a")?.click();
        }}
        className="[&_tbody_tr]:cursor-pointer [&_tbody_td]:h-[53px] [&_td]:w-px [&_td:first-child]:w-full [&_th]:w-px [&_th:first-child]:w-full [&_td:nth-child(n+2):nth-child(-n+5)]:px-5 [&_th:nth-child(n+2):nth-child(-n+5)]:px-5"
      >
        <DataTable
          columns={columns}
          data={visibleRows}
          page={safePage}
          pageSize={SEQUENCE_PAGE_SIZE}
          total={total}
          onPageChange={setPage}
          emptyMessage="No signals yet."
          getRowId={(row) => row.id}
        />
      </div>
    </div>
  );
}
