"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";

import { DataTable } from "@/components/common/data-table";
import { sequenceColumns } from "@/components/sequences/sequence-columns";
import { performanceWidths } from "@/components/sequences/sequence-performance";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { SEQUENCE_PAGE_SIZE } from "@/lib/pagination";
import type { SequenceListRow } from "@/lib/sequences/types";
import { slideOut } from "@/lib/slide-out";

const GENERIC_ERROR = "Something went wrong. Try again.";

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
  // Deleted rows leave the table as soon as they have slid away.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  // A new name shows at once. It applies only over the name it replaced, so it
  // lapses when the server's rows catch up.
  const [renamed, setRenamed] = useState<
    ReadonlyMap<string, { from: string; to: string }>
  >(() => new Map());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  // Noted on the press: by the click, leaving the box has already saved it.
  const pressedWhileRenaming = useRef(false);
  const rows = useMemo(
    () =>
      sequences
        .filter((row) => !removed.has(row.id))
        .map((row) => {
          const change = renamed.get(row.id);
          return change?.from === row.name ? { ...row, name: change.to } : row;
        }),
    [sequences, removed, renamed],
  );
  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / SEQUENCE_PAGE_SIZE));
  // Deleting the last row of the final page leaves `page` past the end; clamp
  // the rendered page instead of trying to keep the state in lockstep.
  const safePage = Math.min(page, pageCount);
  const visibleRows = useMemo(
    () => rows.slice((safePage - 1) * SEQUENCE_PAGE_SIZE, safePage * SEQUENCE_PAGE_SIZE),
    [rows, safePage],
  );

  const columns = useMemo(() => sequenceColumns(), []);
  // From every row, not only this page, so the icons stay put between pages.
  const widths = useMemo(
    () => performanceWidths(rows.map((row) => row.metrics)),
    [rows],
  );

  const router = useRouter();
  const [deletePending, setDeletePending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRename(row: SequenceListRow, typed: string) {
    setRenamingId(null);
    const name = typed.trim();
    if (name === "" || name === row.name) return;
    setError(null);
    // The stored name, which an earlier rename here may still be covering.
    const from = sequences.find((item) => item.id === row.id)?.name ?? row.name;
    setRenamed((current) => new Map(current).set(row.id, { from, to: name }));
    const fail = (message: string) => {
      setRenamed((current) => {
        const next = new Map(current);
        next.delete(row.id);
        return next;
      });
      setError(message);
    };

    try {
      const response = await fetch(`/api/sequences/${row.id}`, {
        method: "PATCH",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) {
        fail(await friendlyApiErrorResponse(response));
        return;
      }
      router.refresh();
    } catch {
      fail(GENERIC_ERROR);
    }
  }

  async function handleDelete(row: SequenceListRow) {
    setDeletePending(true);
    setError(null);
    // The row leaves as the delete is asked for, and returns if it fails.
    const restore = await slideOut([row.id], {
      duration: 480,
      easing: "cubic-bezier(0.45, 0, 0.15, 1)",
    });
    setRemoved((current) => new Set(current).add(row.id));
    const fail = (message: string) => {
      restore();
      setRemoved((current) => {
        const next = new Set(current);
        next.delete(row.id);
        return next;
      });
      setError(message);
    };

    try {
      const response = await fetch(`/api/sequences/${row.id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });
      // A 404 means it is already gone.
      if (!response.ok && response.status !== 404) {
        fail(await friendlyApiErrorResponse(response));
        return;
      }
      router.refresh();
    } catch {
      fail(GENERIC_ERROR);
    } finally {
      setDeletePending(false);
    }
  }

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

      {error !== null ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {/* Name takes the spare width. Every other column shrinks to its widest
          item, so that item has the same margin on both sides: 15px on Actions,
          13.33px on Status, 20px on Progression and Created, 16.875px on Performance. A click on a row, outside its
          Actions cell, opens the signal. Rows are 53px tall
          (Ben, 2026-12-31 screenshot), whatever their contents. */}
      <div
        onMouseDownCapture={() => {
          pressedWhileRenaming.current = renamingId !== null;
        }}
        onClick={(event) => {
          // Clicking away from a name only saves it.
          if (pressedWhileRenaming.current) return;
          const target = event.target as HTMLElement;
          if (target.closest("a, button, input, td:last-child")) return;
          target.closest("tbody tr")?.querySelector("a")?.click();
        }}
        className="[&_tbody_tr]:cursor-pointer [&_tbody_td]:h-[53px] [&_td]:w-px [&_td:first-child]:w-full [&_th]:w-px [&_th:first-child]:w-full [&_td:nth-child(2)]:px-[13.33px] [&_th:nth-child(2)]:px-[13.33px] [&_td:nth-child(3)]:px-5 [&_th:nth-child(3)]:px-5 [&_td:nth-child(4)]:px-5 [&_th:nth-child(4)]:px-5 [&_td:nth-child(5)]:px-[16.875px] [&_th:nth-child(5)]:px-[16.875px] [&_td:nth-child(6)]:px-[15px] [&_th:nth-child(6)]:px-[15px] [&_th:last-child]:text-center"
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
          meta={{
            performanceWidths: widths,
            sequenceActions: {
              deletePending,
              renamingId,
              onRename: (row) => setRenamingId(row.id),
              onRenameSave: (row, typed) => void handleRename(row, typed),
              onRenameCancel: () => setRenamingId(null),
              onDelete: (row) => void handleDelete(row),
            },
          }}
        />
      </div>
    </div>
  );
}
