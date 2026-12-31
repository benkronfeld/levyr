"use client";

import { LoadingWord } from "@/components/common/loading-word";
import { useCallback, useMemo, useState, useTransition } from "react";
import { CompanyLogosProvider } from "@/components/common/company-avatar";
import { PopupDataProvider } from "@/components/profile/popup-data";
import { useRouter } from "next/navigation";
import {
  ListChecksIcon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
} from "lucide-react";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import {
  companyColumns,
  type CompanyFieldSave,
  type CompanyInlineField,
} from "@/components/companies/company-columns";
import { CsvImportDialog } from "@/components/import/csv-import-dialog";
import { AddPanel } from "@/components/common/add-panel";
import { EditPanel } from "@/components/common/edit-panel";
import { CompanyPopup } from "@/components/companies/company-popup";
import {
  DataTable,
  DeleteAction,
  HeaderAction,
} from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { SearchInput } from "@/components/common/search-input";
import { useAutofill } from "@/components/common/use-autofill";
import { TOP_ROW } from "@/components/common/top-row";
import { ListBreadcrumb } from "@/components/lists/list-breadcrumb";
import { ListMembershipDialog } from "@/components/lists/list-membership-dialog";
import { ListPanel } from "@/components/lists/list-panel";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import type { CompanyPage, CompanyRow, Tag } from "@/lib/companies/types";
import { mergeRowOrder } from "@/lib/lists/member-order-schema";
import { moveIdAfter, moveIdBefore } from "@/lib/lists/reorder";
import { folderForList } from "@/lib/lists/tree";
import type { AudienceList, ListTree } from "@/lib/lists/types";
import { slideOut } from "@/lib/slide-out";

interface CompaniesWorkspaceProps {
  tree: ListTree;
  selectedList: AudienceList | null;
  data: CompanyPage;
  allTags: Tag[];
  q: string;
}

interface BulkDeleteResponse {
  deleted: number;
  failed: number;
}

const GENERIC_ERROR = "Something went wrong. Try again.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Reads the saved field from `{ company }`, falling back to the submitted value. */
function readSavedCompanyField(
  payload: unknown,
  field: CompanyInlineField,
  fallback: string | null,
): string | null {
  if (!isRecord(payload) || !isRecord(payload.company)) return fallback;
  const value = payload.company[field];
  if (value === null) return null;
  return typeof value === "string" ? value : fallback;
}

export function CompaniesWorkspace({
  tree,
  selectedList,
  data,
  allTags,
  q,
}: CompaniesWorkspaceProps) {
  const router = useRouter();
  const autofill = useAutofill({
    kind: "companies",
    onRefresh: () => router.refresh(),
  });
  const clearAutofillValue = autofill.clearValue;
  const clearAutofillRow = autofill.clearRow;
  const [isPending, startTransition] = useTransition();
  const [editCompany, setEditCompany] = useState<CompanyRow | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [profileCompany, setProfileCompany] = useState<CompanyRow | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [csvOpen, setCsvOpen] = useState(false);
  const [membershipOpen, setMembershipOpen] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const [reorderPending, setReorderPending] = useState(false);
  const [reorderError, setReorderError] = useState<string | null>(null);

  // The workspace is keyed by list only, so the search box keeps focus while
  // results load. What belongs to the rows on screen is dropped here instead
  // when the search or page changes. Autofill carries over.
  const [shown, setShown] = useState({ q, page: data.page });
  if (shown.q !== q || shown.page !== data.page) {
    setShown({ q, page: data.page });
    setSelectedIds(new Set());
    setOrder(null);
    setReorderError(null);
    setDeleteError(null);
    setMembershipOpen(false);
  }

  // The row order shown after an optimistic drop. It is cleared on failure and
  // whenever the list, search, or page changes.
  const orderedCompanies = useMemo(() => {
    const byId = new Map(data.companies.map((company) => [company.id, company]));
    return mergeRowOrder([...byId.keys()], order)
      .map((id) => byId.get(id))
      .filter((company): company is CompanyRow => company !== undefined);
  }, [data.companies, order]);

  const selectedCompanies = data.companies.filter((company) =>
    selectedIds.has(company.id),
  );
  const singleSelected =
    selectedCompanies.length === 1 ? selectedCompanies[0] : null;
  // How many selected companies are in each list; drives checked / indeterminate.
  const memberCounts = new Map<string, number>();
  for (const company of selectedCompanies) {
    for (const listId of company.list_ids) {
      memberCounts.set(listId, (memberCounts.get(listId) ?? 0) + 1);
    }
  }

  /** Keeps only rows that are on this page, so stale ids never count. */
  function handleSelectionChange(next: Set<string>) {
    setDeleteError(null);
    const visible = new Set(data.companies.map((company) => company.id));
    setSelectedIds(new Set([...next].filter((id) => visible.has(id))));
  }

  /** PATCHes a single company field for inline cell editing. */
  const saveCompanyField: CompanyFieldSave = useCallback(
    async (companyId, field, value) => {
      const response = await fetch(`/api/companies/${companyId}`, {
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

      const saved = readSavedCompanyField(
        await response.json(),
        field,
        value,
      );
      // A manual clear must not resurrect the value autofill put there.
      if (saved === null || saved === "") {
        clearAutofillValue(`${companyId}:${field}`);
      }
      router.refresh();
      return saved;
    },
    [router, clearAutofillValue],
  );

  const openCompany = useCallback((company: CompanyRow) => {
    setProfileCompany(company);
  }, []);

  const handleSaved = useCallback(() => {
    // The dialog may have cleared fields autofill filled; the refreshed row is
    // authoritative, so drop its transient values.
    if (editCompany !== null) clearAutofillRow(editCompany.id);
    setEditCompany(null);
    router.refresh();
  }, [editCompany, clearAutofillRow, router]);

  function buildUrl(overrides: {
    q?: string;
    page?: number;
  }): string {
    if (selectedList === null) return "/leads/companies";

    const params = new URLSearchParams();
    params.set("list_id", selectedList.id);

    const nextQ = overrides.q ?? q;
    if (nextQ.length > 0) params.set("q", nextQ);

    const nextPage = overrides.page ?? data.page;
    if (nextPage > 1) params.set("page", String(nextPage));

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

  function clearSelection() {
    setSelectedIds(new Set());
  }

  async function handleBulkDelete() {
    setDeletePending(true);
    setDeleteError(null);
    // The rows leave as the delete is asked for, and return if it fails.
    const ids = selectedCompanies.map((company) => company.id);
    const restore = await slideOut(ids);
    const fail = (message: string) => {
      restore();
      setDeleteError(message);
    };

    try {
      const response = await fetch("/api/companies/bulk", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          action: "delete",
          ids,
        }),
      });

      if (!response.ok) {
        fail(await friendlyApiErrorResponse(response));
        return;
      }

      const result = (await response.json()) as BulkDeleteResponse;
      router.refresh();

      if (result.failed > 0) {
        fail(
          `${result.deleted} deleted. ${result.failed} could not be deleted. Try again.`,
        );
        return;
      }

      clearSelection();
    } catch {
      fail(GENERIC_ERROR);
    } finally {
      setDeletePending(false);
    }
  }

  function handleMembershipDone() {
    setMembershipOpen(false);
    clearSelection();
    router.refresh();
  }

  /**
   * Applies a drop optimistically, then persists the whole visible order via
   * the anchor. Failure restores the server order and shows a short message.
   */
  async function handleReorder(
    movedId: string,
    anchor: { beforeId: string } | { afterId: string },
  ) {
    if (selectedList === null || reorderPending) return;

    const visibleIds = orderedCompanies.map((company) => company.id);
    let next: string[];
    try {
      next =
        "beforeId" in anchor
          ? moveIdBefore(visibleIds, movedId, anchor.beforeId)
          : moveIdAfter(visibleIds, movedId, anchor.afterId);
    } catch {
      return;
    }

    // Dropping a row onto its own adjacent edge changes nothing.
    if (next.every((id, index) => id === visibleIds[index])) return;

    setReorderError(null);
    setReorderPending(true);
    setOrder(next);

    try {
      const body =
        "beforeId" in anchor
          ? { moved_id: movedId, before_id: anchor.beforeId }
          : { moved_id: movedId, after_id: anchor.afterId };

      const response = await fetch(`/api/lists/${selectedList.id}/reorder`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        setOrder(null);
        setReorderError(await friendlyApiErrorResponse(response));
        router.refresh();
        return;
      }

      router.refresh();
    } catch {
      setOrder(null);
      setReorderError(GENERIC_ERROR);
      router.refresh();
    } finally {
      setReorderPending(false);
    }
  }

  const folder =
    selectedList === null ? null : folderForList(tree, selectedList);

  return (
    <CompanyLogosProvider logos={data.logos}>
      <PopupDataProvider data={data.popups}>
      <SidebarSlot>
        <ListPanel
          type="companies"
          basePath="/leads/companies"
          tree={tree}
          selectedListId={selectedList?.id ?? null}
        />
      </SidebarSlot>

      <div className="flex flex-col gap-3">
        <div className={TOP_ROW}>
          <h1 className="flex min-w-0 items-baseline gap-2 text-lg font-medium tracking-tight text-foreground">
            <ListBreadcrumb
              defaultLabel="Companies"
              list={selectedList}
              folder={folder}
            />
          </h1>
          <div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
            {selectedList === null ? null : (
              <div className="w-full sm:w-64 lg:w-72">
                <SearchInput
                  value={q}
                  onCommit={handleSearch}
                  label="Search companies"
                  placeholder="Search companies"
                  pending={isPending}
                  hideLabel
                />
              </div>
            )}
            <Button
              type="button"
              variant="brand"
              onClick={() => setAddOpen(true)}
              disabled={selectedList === null}
              className="h-[34px] shrink-0"
            >
              <PlusIcon aria-hidden="true" className="-ml-[2.5px]" />
              Add company
            </Button>
          </div>
        </div>

        {autofill.error !== null ? (
          <p role="alert" className="text-sm text-destructive">
            {autofill.error}
          </p>
        ) : null}

        {deleteError !== null ? (
          <p role="alert" className="text-sm text-destructive">
            {deleteError}
          </p>
        ) : null}

        {reorderError !== null ? (
          <p role="alert" className="text-sm text-destructive">
            {reorderError}
          </p>
        ) : null}

        {selectedList === null ? (
          <EmptyState
            title="No list selected"
          />
        ) : (
          <DataTable
            columns={companyColumns}
            meta={{
              companies: {
                onSaveField: saveCompanyField,
                allTags,
                onOpenCompany: openCompany,
                autofillValues: autofill.values,
                autofillNotices: autofill.notices,
              },
            }}
            data={orderedCompanies}
            page={data.page}
            pageSize={data.page_size}
            total={data.total}
            onPageChange={handlePageChange}
            emptyMessage={
              q.length > 0
                ? "No companies match your search."
                : "No companies in this list yet."
            }
            headerActions={{
              name: (
                <HeaderAction
                  disabled={singleSelected === null}
                  onClick={() => {
                    if (singleSelected !== null) {
                      setEditCompany(singleSelected);
                    }
                  }}
                >
                  <PencilIcon aria-hidden="true" />
                  Edit
                </HeaderAction>
              ),
              location: (
                <HeaderAction
                  disabled={singleSelected === null}
                  onClick={() => setMembershipOpen(true)}
                >
                  <ListChecksIcon aria-hidden="true" />
                  Lists
                </HeaderAction>
              ),
              industry: (
                <HeaderAction
                  disabled={autofill.running}
                  onClick={() => {
                    void autofill.run(
                      selectedCompanies.map((company) => company.id),
                    );
                  }}
                >
                  <SparklesIcon aria-hidden="true" />
                  {autofill.running ? <LoadingWord /> : "Autofill"}
                </HeaderAction>
              ),
              website: (
                <DeleteAction
                // A changed selection must be confirmed afresh.
                key={[...selectedIds].join()}
                disabled={deletePending}
                onConfirm={() => void handleBulkDelete()}
              />
              ),
            }}
            getRowId={(company) => company.id}
            selection={{
              selected: selectedIds,
              onChange: handleSelectionChange,
              getRowLabel: (company) => company.name,
            }}
            frozenColumn="name"
            rowReorder={{
              onReorder: handleReorder,
              disabled: q.length > 0 || reorderPending,
            }}
          />
        )}

        {profileCompany !== null ? (
          <CompanyPopup
            key={profileCompany.id}
            company={profileCompany}
            onClose={() => setProfileCompany(null)}
          />
        ) : null}

        <AddPanel
          kind="companies"
          open={addOpen}
          onOpenChange={setAddOpen}
          listId={selectedList?.id ?? ""}
          onAdded={() => router.refresh()}
          onImportCsv={() => setCsvOpen(true)}
        />

        {editCompany !== null ? (
          <EditPanel
            key={editCompany.id}
            kind="companies"
            record={editCompany}
            onClose={() => setEditCompany(null)}
            onSaved={handleSaved}
          />
        ) : null}

        <CsvImportDialog
          open={csvOpen}
          onOpenChange={setCsvOpen}
          kind="companies"
          listId={selectedList?.id ?? null}
          onImported={() => router.refresh()}
        />


        {membershipOpen ? (
          <ListMembershipDialog
            open
            onOpenChange={(open) => {
              if (!open) setMembershipOpen(false);
            }}
            tree={tree}
            memberIds={selectedCompanies.map((company) => company.id)}
            memberCounts={memberCounts}
            audience="companies"
            onDone={handleMembershipDone}
          />
        ) : null}
      </div>
      </PopupDataProvider>
    </CompanyLogosProvider>
  );
}
