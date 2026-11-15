"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { DataTable } from "@/components/common/data-table";
import { SearchInput } from "@/components/common/search-input";
import { leadColumns } from "@/components/leads/lead-columns";
import { LeadDialog } from "@/components/leads/lead-dialog";
import { ListPanel } from "@/components/lists/list-panel";
import { Button } from "@/components/ui/button";
import type { LeadPage, LeadRow } from "@/lib/leads/types";
import { flattenLists } from "@/lib/lists/tree";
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

  const countLabel = `${data.total} ${data.total === 1 ? "person" : "people"}`;
  const context =
    selectedList === null
      ? "Create a list to add people."
      : q.length > 0
        ? `${countLabel} for "${q}" in ${selectedList.name}`
        : `${countLabel} in ${selectedList.name}`;

  const emptyMessage =
    selectedList === null
      ? "Create a list first."
      : q.length > 0
        ? "No matches."
        : "No people in this list yet.";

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

      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-medium tracking-tight text-black">
              People
            </h1>
            <p className="mt-1 text-sm text-gray-600">{context}</p>
          </div>
          <Button
            type="button"
            onClick={openCreate}
            disabled={selectedList === null}
          >
            <PlusIcon aria-hidden="true" />
            Add lead
          </Button>
        </div>

        <div className="w-full max-w-sm">
          <SearchInput
            value={q}
            onCommit={handleSearchCommit}
            pending={pending}
            label="Search people"
            placeholder="Search by name, email, company, or title"
          />
        </div>

        <DataTable
          columns={leadColumns((lead) => setDialog({ mode: "edit", lead }))}
          data={data.leads}
          page={data.page}
          pageSize={pageSize}
          total={data.total}
          onPageChange={handlePageChange}
          emptyMessage={emptyMessage}
          getRowId={(row) => row.id}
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
      </div>
    </>
  );
}
