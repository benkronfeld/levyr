"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { SearchInput } from "@/components/common/search-input";
import { formatSettingDate } from "@/components/settings/format";
import { SuppressionAddDialog } from "@/components/settings/suppression-add-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import type { SuppressionReason } from "@/lib/settings/schema";

const GENERIC_ERROR = "Something went wrong. Try again.";

/** Client-safe mirror of the repository's suppression row/page shape. */
export interface SuppressionEntry {
  id: string;
  email: string | null;
  domain: string | null;
  reason: SuppressionReason;
  created_at: string | null;
}

export interface SuppressionPageData {
  entries: SuppressionEntry[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

interface SuppressionWorkspaceProps {
  data: SuppressionPageData;
  q: string;
}

function entryValue(row: SuppressionEntry): string {
  return row.email ?? row.domain ?? "—";
}

export function SuppressionWorkspace({ data, q }: SuppressionWorkspaceProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [addOpen, setAddOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<SuppressionEntry | null>(null);
  const [removePending, setRemovePending] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  function buildUrl(overrides: {
    q?: string;
    page?: number;
    pageSize?: number;
  }): string {
    const params = new URLSearchParams();

    const nextQ = overrides.q ?? q;
    if (nextQ.length > 0) params.set("q", nextQ);

    const nextPage = overrides.page ?? data.page;
    if (nextPage > 1) params.set("page", String(nextPage));

    const nextPageSize = overrides.pageSize ?? data.page_size;
    if (nextPageSize !== DEFAULT_PAGE_SIZE) {
      params.set("page_size", String(nextPageSize));
    }

    const query = params.toString();
    return query.length > 0
      ? `/settings/suppression?${query}`
      : "/settings/suppression";
  }

  function handleSearch(next: string) {
    startTransition(() => {
      router.replace(buildUrl({ q: next, page: 1 }));
    });
  }

  function handlePageChange(next: number) {
    startTransition(() => {
      router.push(buildUrl({ page: next }));
    });
  }

  function handlePageSizeChange(next: number) {
    startTransition(() => {
      router.replace(buildUrl({ page: 1, pageSize: next }));
    });
  }

  const requestRemove = useCallback((row: SuppressionEntry) => {
    setRemoveError(null);
    setRemoveTarget(row);
  }, []);

  const columns = useMemo<ColumnDef<SuppressionEntry, unknown>[]>(
    () => [
      {
        id: "entry",
        header: "Entry",
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="text-sm font-medium text-black">
              {entryValue(row.original)}
            </p>
            <p className="text-xs text-gray-500">
              {row.original.email !== null ? "Email" : "Domain"}
            </p>
          </div>
        ),
      },
      {
        id: "reason",
        header: "Reason",
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className="bg-gray-200 font-normal text-black capitalize"
          >
            {row.original.reason}
          </Badge>
        ),
      },
      {
        id: "created",
        header: "Added",
        cell: ({ row }) => (
          <span className="text-sm text-gray-600">
            {formatSettingDate(row.original.created_at)}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => requestRemove(row.original)}
          >
            Remove
          </Button>
        ),
      },
    ],
    [requestRemove],
  );

  async function handleRemove() {
    if (removeTarget === null) return;

    setRemovePending(true);
    setRemoveError(null);

    try {
      const response = await fetch(`/api/suppression/${removeTarget.id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      // A 404 means the entry is already gone; treat it as success.
      if (!response.ok && response.status !== 404) {
        setRemoveError(await friendlyApiErrorResponse(response));
        return;
      }

      setRemoveTarget(null);
      router.refresh();
    } catch {
      setRemoveError(GENERIC_ERROR);
    } finally {
      setRemovePending(false);
    }
  }

  function handleSaved() {
    setAddOpen(false);
    router.refresh();
  }

  const addButton = (
    <Button
      type="button"
      variant="brand"
      className="shrink-0"
      onClick={() => setAddOpen(true)}
    >
      <PlusIcon aria-hidden="true" />
      Add entry
    </Button>
  );

  const showEmptyState = data.total === 0 && q === "";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-200 pb-3">
        <h1 className="text-lg font-medium tracking-tight text-black">Suppression</h1>
        <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
          <div className="w-full sm:w-64 lg:w-72">
            <SearchInput
              value={q}
              onCommit={handleSearch}
              label="Search suppression"
              placeholder="Search email, domain, or reason"
              pending={isPending}
              hideLabel
            />
          </div>
          {addButton}
        </div>
      </div>

      {showEmptyState ? (
        <EmptyState
          title="No suppression entries"
          description="Add an email or domain to stop sequences from emailing it."
          action={
            <Button
              type="button"
              variant="brand"
              onClick={() => setAddOpen(true)}
            >
              Add entry
            </Button>
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={data.entries}
          page={data.page}
          pageSize={data.page_size}
          total={data.total}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
          emptyMessage={
            q.length > 0
              ? "No entries match your search."
              : "No suppression entries yet."
          }
          getRowId={(row) => row.id}
        />
      )}

      <SuppressionAddDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRemoveTarget(null);
            setRemoveError(null);
          }
        }}
        title={
          removeTarget === null
            ? "Remove suppression entry?"
            : `Remove ${entryValue(removeTarget)}?`
        }
        description={
          removeError ??
          "Sequences will be allowed to email this address or domain again."
        }
        confirmLabel="Remove"
        onConfirm={() => {
          void handleRemove();
        }}
        pending={removePending}
        destructive
      />
    </div>
  );
}
