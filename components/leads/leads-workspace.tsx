"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ListMinusIcon,
  ListPlusIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataTable } from "@/components/common/data-table";
import { SearchInput } from "@/components/common/search-input";
import { SelectionToolbar } from "@/components/common/selection-toolbar";
import {
  leadColumns,
  type LeadFieldSave,
  type LeadInlineField,
} from "@/components/leads/lead-columns";
import { LeadDialog } from "@/components/leads/lead-dialog";
import { ListMembershipDialog } from "@/components/lists/list-membership-dialog";
import { ListPanel } from "@/components/lists/list-panel";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import type { LeadPage, LeadRow } from "@/lib/leads/types";
import { flattenLists, folderNameForList } from "@/lib/lists/tree";
import type { AudienceList, ListTree } from "@/lib/lists/types";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";

interface LeadsWorkspaceProps {
  tree: ListTree;
  selectedList: AudienceList | null;
  data: LeadPage;
  q: string;
  pageSize: number;
}

type LeadDialogState = { mode: "create" } | { mode: "edit"; lead: LeadRow };
type MembershipMode = "add" | "remove";

interface BulkDeleteResponse {
  deleted: number;
  blocked: number;
  failed: number;
}

const GENERIC_ERROR = "Something went wrong. Try again.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Reads the saved field from `{ lead }`, falling back to the submitted value. */
function readSavedLeadField(
  payload: unknown,
  field: LeadInlineField,
  fallback: string,
): string | null {
  if (!isRecord(payload) || !isRecord(payload.lead)) return fallback;
  const value = payload.lead[field];
  if (value === null) return null;
  return typeof value === "string" ? value : fallback;
}

export function LeadsWorkspace({
  tree,
  selectedList,
  data,
  q,
  pageSize,
}: LeadsWorkspaceProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<LeadDialogState | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [membershipMode, setMembershipMode] = useState<MembershipMode | null>(
    null,
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const selectedLeads = data.leads.filter((lead) => selectedIds.has(lead.id));
  const singleSelected =
    selectedLeads.length === 1 ? selectedLeads[0] : null;
  const memberListIds = new Set(
    selectedLeads.flatMap((lead) => lead.list_ids),
  );

  /** Keeps only rows that are on this page, so stale ids never count. */
  function handleSelectionChange(next: Set<string>) {
    const visible = new Set(data.leads.map((lead) => lead.id));
    setSelectedIds(new Set([...next].filter((id) => visible.has(id))));
  }

  const folderName =
    selectedList === null ? null : folderNameForList(tree, selectedList);

  const emptyMessage =
    selectedList === null
      ? "Create a list first."
      : q.length > 0
        ? "No matches."
        : "No people in this list yet.";

  function clearSelection() {
    setSelectedIds(new Set());
  }

  function openCreate() {
    if (selectedList === null) return;
    setDialog({ mode: "create" });
  }

  function handleSearchCommit(next: string) {
    if (selectedList === null) return;

    const params = new URLSearchParams({
      list_id: selectedList.id,
      page: "1",
    });
    if (next.length > 0) params.set("q", next);
    if (pageSize !== DEFAULT_PAGE_SIZE) params.set("page_size", String(pageSize));

    startTransition(() => router.replace(`/leads?${params.toString()}`));
  }

  function handlePageChange(next: number) {
    if (selectedList === null) return;

    const params = new URLSearchParams({
      list_id: selectedList.id,
      page: String(next),
    });
    if (q.length > 0) params.set("q", q);
    if (pageSize !== DEFAULT_PAGE_SIZE) params.set("page_size", String(pageSize));

    startTransition(() => router.replace(`/leads?${params.toString()}`));
  }

  function handleSaved(saved: LeadRow) {
    const previous = dialog;
    setDialog(null);

    // A new lead may not be in the list being viewed; jump to its first list
    // so the user can see it instead of refreshing an unrelated table.
    if (
      previous?.mode === "create" &&
      selectedList !== null &&
      !saved.list_ids.includes(selectedList.id)
    ) {
      const first = flattenLists(tree).find((list) =>
        saved.list_ids.includes(list.id),
      );
      if (first !== undefined) {
        router.push(`/leads?list_id=${first.id}`);
        return;
      }
    }

    router.refresh();
  }

  async function handleBulkDelete() {
    setDeletePending(true);
    setDeleteError(null);

    try {
      const response = await fetch("/api/leads/bulk", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          action: "delete",
          ids: selectedLeads.map((lead) => lead.id),
        }),
      });

      if (!response.ok) {
        setDeleteError(await friendlyApiErrorResponse(response));
        return;
      }

      const result = (await response.json()) as BulkDeleteResponse;
      router.refresh();

      if (result.blocked > 0 || result.failed > 0) {
        const parts = [`${result.deleted} deleted.`];
        if (result.blocked > 0) {
          parts.push(
            `${result.blocked} could not be deleted because they belong to an enrollment.`,
          );
        }
        if (result.failed > 0) {
          parts.push(`${result.failed} could not be deleted. Try again.`);
        }
        setDeleteError(parts.join(" "));
        return;
      }

      setDeleteOpen(false);
      clearSelection();
    } catch {
      setDeleteError(GENERIC_ERROR);
    } finally {
      setDeletePending(false);
    }
  }

  function handleMembershipDone() {
    setMembershipMode(null);
    clearSelection();
    router.refresh();
  }

  /** PATCHes a single lead field for inline cell editing. */
  const saveLeadField: LeadFieldSave = async (leadId, field, value) => {
    const response = await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ [field]: value }),
    });

    if (!response.ok) {
      throw new Error(await friendlyApiErrorResponse(response));
    }

    const saved = readSavedLeadField(await response.json(), field, value);
    router.refresh();
    return saved;
  };

  return (
    <>
      <SidebarSlot>
        <ListPanel
          type="leads"
          basePath="/leads"
          tree={tree}
          selectedListId={selectedList?.id ?? null}
        />
      </SidebarSlot>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-200 pb-3">
          <h1 className="flex min-w-0 items-baseline gap-2 text-lg font-medium tracking-tight text-black">
            {selectedList === null ? (
              <span className="shrink-0">People</span>
            ) : (
              <>
                <span className="min-w-0 truncate">
                  {folderName ?? "People"}
                </span>
                <span aria-hidden="true" className="shrink-0 text-gray-400">
                  /
                </span>
                <span className="min-w-0 truncate">{selectedList.name}</span>
              </>
            )}
          </h1>
          <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
            <div className="w-full sm:w-72">
              <SearchInput
                value={q}
                onCommit={handleSearchCommit}
                pending={pending}
                label="Search people"
                placeholder="Search by name, email, company, or title"
                hideLabel
                inputClassName="placeholder:text-xs"
              />
            </div>
            <Button
              type="button"
              variant="brand"
              onClick={openCreate}
              disabled={selectedList === null}
              className="shrink-0"
            >
              <PlusIcon aria-hidden="true" />
              Add lead
            </Button>
          </div>
        </div>

        <SelectionToolbar
          open={selectedLeads.length > 0}
          count={selectedLeads.length}
          onClear={clearSelection}
        >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={singleSelected === null}
              onClick={() => {
                if (singleSelected !== null) {
                  setDialog({ mode: "edit", lead: singleSelected });
                }
              }}
            >
              <PencilIcon aria-hidden="true" />
              Edit
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
            >
              <Trash2Icon aria-hidden="true" />
              Delete
            </Button>
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-gray-200" />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMembershipMode("add")}
            >
              <ListPlusIcon aria-hidden="true" />
              Add to list
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMembershipMode("remove")}
            >
              <ListMinusIcon aria-hidden="true" />
              Remove from list
            </Button>
        </SelectionToolbar>

        <DataTable
          columns={leadColumns({ onSaveField: saveLeadField })}
          data={data.leads}
          page={data.page}
          pageSize={pageSize}
          total={data.total}
          onPageChange={handlePageChange}
          emptyMessage={emptyMessage}
          getRowId={(row) => row.id}
          selection={{
            selected: selectedIds,
            onChange: handleSelectionChange,
            getRowLabel: (lead) => lead.full_name,
          }}
        />

        {dialog !== null ? (
          <LeadDialog
            open
            onOpenChange={(open) => {
              if (!open) setDialog(null);
            }}
            mode={dialog.mode}
            lead={dialog.mode === "edit" ? dialog.lead : null}
            tree={tree}
            currentListId={selectedList?.id ?? null}
            onSaved={handleSaved}
          />
        ) : null}

        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={(open) => {
            if (!open) {
              setDeleteOpen(false);
              setDeleteError(null);
            }
          }}
          title={`Delete ${selectedLeads.length} ${
            selectedLeads.length === 1 ? "person" : "people"
          }?`}
          description={
            deleteError ??
            "This removes them from every list. This cannot be undone."
          }
          confirmLabel="Delete"
          onConfirm={handleBulkDelete}
          pending={deletePending}
          destructive
        />

        {membershipMode !== null ? (
          <ListMembershipDialog
            key={membershipMode}
            open
            onOpenChange={(open) => {
              if (!open) setMembershipMode(null);
            }}
            mode={membershipMode}
            tree={tree}
            currentListId={selectedList?.id ?? null}
            memberIds={selectedLeads.map((lead) => lead.id)}
            memberListIds={memberListIds}
            audience="leads"
            onDone={handleMembershipDone}
          />
        ) : null}
      </div>
    </>
  );
}
