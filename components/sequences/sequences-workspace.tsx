"use client";

import {
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataTable } from "@/components/common/data-table";
import { sequenceColumns } from "@/components/sequences/sequence-columns";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import {
  DEFAULT_SEQUENCE_PAGE_SIZE,
  SEQUENCE_PAGE_SIZE_OPTIONS,
  parseSequencePageSizeOption,
} from "@/lib/pagination";
import {
  getPageSizeServerSnapshot,
  getSequencePageSizeSnapshot,
  rememberSequencePageSize,
  subscribeToPageSize,
} from "@/lib/pagination-preference-client";
import { deleteSequenceDescription } from "@/lib/sequences/delete";
import type { SequenceListRow } from "@/lib/sequences/types";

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
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [actionPendingId, setActionPendingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SequenceListRow | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // This table has its own size cookie, read without a remount or an effect.
  const rememberedPageSize = useSyncExternalStore(
    subscribeToPageSize,
    getSequencePageSizeSnapshot,
    getPageSizeServerSnapshot,
  );
  const pageSize = rememberedPageSize ?? DEFAULT_SEQUENCE_PAGE_SIZE;

  const total = sequences.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  // Deleting the last row of the final page leaves `page` past the end; clamp
  // the rendered page instead of trying to keep the state in lockstep.
  const safePage = Math.min(page, pageCount);
  const visibleRows = useMemo(
    () => sequences.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sequences, safePage, pageSize],
  );

  function handlePageSizeChange(next: number) {
    const size = parseSequencePageSizeOption(next);
    if (size === null) return;
    rememberSequencePageSize(size);
    setPage(1);
  }

  const handleTogglePause = useCallback(
    async (sequence: SequenceListRow) => {
      if (sequence.status !== "active") return;

      const action = sequence.paused_at === null ? "pause" : "resume";
      setActionPendingId(sequence.id);
      setActionError(null);

      try {
        const response = await fetch(`/api/sequences/${sequence.id}/${action}`, {
          method: "POST",
          headers: { Accept: "application/json" },
        });

        if (!response.ok) {
          setActionError(await friendlyApiErrorResponse(response));
          return;
        }

        router.refresh();
      } catch {
        setActionError(GENERIC_ERROR);
      } finally {
        setActionPendingId(null);
      }
    },
    [router],
  );

  const requestDelete = useCallback((sequence: SequenceListRow) => {
    setDeleteError(null);
    setDeleteTarget(sequence);
  }, []);

  const columns = useMemo(
    () =>
      sequenceColumns({
        onTogglePause: (sequence) => {
          void handleTogglePause(sequence);
        },
        onDelete: requestDelete,
        busyId: actionPendingId,
      }),
    [handleTogglePause, requestDelete, actionPendingId],
  );

  async function handleDelete() {
    if (deleteTarget === null) return;

    setDeletePending(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/sequences/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      // A 404 means the sequence is already gone; treat it as success.
      if (!response.ok && response.status !== 404) {
        setDeleteError(await friendlyApiErrorResponse(response));
        return;
      }

      setDeleteTarget(null);
      router.refresh();
    } catch {
      setDeleteError(GENERIC_ERROR);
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
        <Button asChild variant="brand" className="ml-auto shrink-0">
          <Link href="/sequences/new">
            <PlusIcon aria-hidden="true" />
            New signal
          </Link>
        </Button>
      </div>

      {overview}

      {actionError !== null ? (
        <p
          role="alert"
          className="rounded-md border border-red-500/30 bg-red-500/15 px-3 py-2 text-sm text-red-300"
        >
          {actionError}
        </p>
      ) : null}

      <DataTable
        columns={columns}
        data={visibleRows}
        page={safePage}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={handlePageSizeChange}
        pageSizeOptions={SEQUENCE_PAGE_SIZE_OPTIONS}
        emptyMessage="No signals yet."
        getRowId={(row) => row.id}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        title={
          deleteTarget === null
            ? "Delete signal?"
            : `Delete ${deleteTarget.name}?`
        }
        description={
          deleteError ??
          (deleteTarget === null
            ? ""
            : deleteSequenceDescription(deleteTarget.status))
        }
        confirmLabel="Delete"
        onConfirm={() => {
          void handleDelete();
        }}
        pending={deletePending}
        destructive
      />
    </div>
  );
}
