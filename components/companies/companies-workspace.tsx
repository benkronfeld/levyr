"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { createCompanyColumns } from "@/components/companies/company-columns";
import { CompanyDialog } from "@/components/companies/company-dialog";
import { CompanyTagsDialog } from "@/components/companies/company-tags-dialog";
import { DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { SearchInput } from "@/components/common/search-input";
import { ListPanel } from "@/components/lists/list-panel";
import { Button } from "@/components/ui/button";
import type { CompanyPage, CompanyRow, Tag } from "@/lib/companies/types";
import type { AudienceList, ListTree } from "@/lib/lists/types";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";

interface CompaniesWorkspaceProps {
  tree: ListTree;
  selectedList: AudienceList | null;
  data: CompanyPage;
  allTags: Tag[];
  q: string;
  pageSize: number;
}

type CompanyDialogState =
  | { mode: "create" }
  | { mode: "edit"; company: CompanyRow };

export function CompaniesWorkspace({
  tree,
  selectedList,
  data,
  allTags,
  q,
  pageSize,
}: CompaniesWorkspaceProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<CompanyDialogState | null>(null);
  const [tagsCompany, setTagsCompany] = useState<CompanyRow | null>(null);

  const handleEdit = useCallback((company: CompanyRow) => {
    setDialog({ mode: "edit", company });
  }, []);

  const handleManageTags = useCallback((company: CompanyRow) => {
    setTagsCompany(company);
  }, []);

  const columns = useMemo(
    () => createCompanyColumns({ onEdit: handleEdit, onManageTags: handleManageTags }),
    [handleEdit, handleManageTags],
  );

  const handleSaved = useCallback(() => {
    setDialog(null);
    setTagsCompany(null);
    router.refresh();
  }, [router]);

  function buildUrl(overrides: { q?: string; page?: number }): string {
    if (selectedList === null) return "/leads/companies";

    const params = new URLSearchParams();
    params.set("list_id", selectedList.id);

    const nextQ = overrides.q ?? q;
    if (nextQ.length > 0) params.set("q", nextQ);

    const nextPage = overrides.page ?? data.page;
    if (nextPage > 1) params.set("page", String(nextPage));

    if (pageSize !== DEFAULT_PAGE_SIZE) {
      params.set("page_size", String(pageSize));
    }

    return `/leads/companies?${params.toString()}`;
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

  const dialogMode = dialog === null ? "create" : dialog.mode;
  const editingCompany =
    dialog !== null && dialog.mode === "edit" ? dialog.company : null;

  return (
    <>
      <SidebarSlot>
        <ListPanel
          type="companies"
          basePath="/leads/companies"
          tree={tree}
          selectedListId={selectedList?.id ?? null}
        />
      </SidebarSlot>

      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-medium tracking-tight text-black">
              Companies
            </h1>
            {selectedList === null ? null : (
              <p className="mt-1 truncate text-sm text-gray-600">
                {selectedList.name}
              </p>
            )}
          </div>
          <Button
            type="button"
            onClick={() => setDialog({ mode: "create" })}
            disabled={selectedList === null}
          >
            <PlusIcon aria-hidden="true" />
            Add company
          </Button>
        </div>

        {selectedList === null ? (
          <EmptyState
            title="No list selected"
            description="Create a list in the sidebar to add companies."
          />
        ) : (
          <>
            <div className="w-full max-w-sm">
              <SearchInput
                value={q}
                onCommit={handleSearch}
                label="Search companies"
                placeholder="Search companies"
                pending={isPending}
              />
            </div>

            <DataTable
              columns={columns}
              data={data.companies}
              page={data.page}
              pageSize={pageSize}
              total={data.total}
              onPageChange={handlePageChange}
              emptyMessage={
                q.length > 0
                  ? "No companies match your search."
                  : "No companies in this list yet."
              }
              getRowId={(company) => company.id}
            />
          </>
        )}

        <CompanyDialog
          open={dialog !== null}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          mode={dialogMode}
          company={editingCompany}
          listId={selectedList?.id ?? null}
          onSaved={handleSaved}
        />

        <CompanyTagsDialog
          open={tagsCompany !== null}
          onOpenChange={(open) => {
            if (!open) setTagsCompany(null);
          }}
          company={tagsCompany}
          allTags={allTags}
          onSaved={handleSaved}
        />
      </div>
    </>
  );
}
