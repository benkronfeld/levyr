"use client";

import {
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataTable } from "@/components/common/data-table";
import { sequenceColumns } from "@/components/sequences/sequence-columns";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { DEFAULT_PAGE_SIZE, isPageSizeOption } from "@/lib/pagination";
import {
  getPageSizeServerSnapshot,
  getPageSizeSnapshot,
  rememberPageSize,
  subscribeToPageSize,
} from "@/lib/pagination-preference-client";
import { deleteSequenceDescription } from "@/lib/sequences/delete";
import type { SequenceListRow } from "@/lib/sequences/types";

const GENERIC_ERROR = "Something went wrong. Try again.";

interface SequencesWorkspaceProps {
  sequences: SequenceListRow[];
}

export function SequencesWorkspace({ sequences }: SequencesWorkspaceProps) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [actionPendingId, setActionPendingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SequenceListRow | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // The footer picker writes a cookie; this table subscribes so it follows a
  // choice made on another table without a remount or an effect.
  const rememberedPageSize = useSyncExternalStore(
    subscribeToPageSize,
    getPageSizeSnapshot,
    getPageSizeServerSnapshot,
  );
  const pageSize = rememberedPageSize ?? DEFAULT_PAGE_SIZE;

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
    if (!isPageSizeOption(next)) return;
    rememberPageSize(next);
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border pb-3">
        <h1 className="text-lg font-medium tracking-tight text-foreground">
          All sequences
        </h1>
        <Button asChild variant="brand" className="ml-auto shrink-0">
          <Link href="/sequences/new">
            <PlusIcon aria-hidden="true" />
            New sequence
          </Link>
        </Button>
      </div>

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
        emptyMessage="No sequences yet. Create one with the button above."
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
            ? "Delete sequence?"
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
