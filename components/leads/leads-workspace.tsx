"use client";

import { LoadingWord } from "@/components/common/loading-word";
import { useMemo, useState, useTransition } from "react";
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
import { ContactProfileDialog } from "@/components/common/contact-profile-dialog";
import { CompanyPopup } from "@/components/companies/company-popup";
import type { CompanyRow } from "@/lib/companies/types";
import {
  DataTable,
  DeleteAction,
  HeaderAction,
} from "@/components/common/data-table";
import { SearchInput } from "@/components/common/search-input";
import { useAutofill } from "@/components/common/use-autofill";
import { TOP_ROW } from "@/components/common/top-row";
import {
  leadColumns,
  type LeadFieldSave,
  type LeadInlineField,
} from "@/components/leads/lead-columns";
import { CsvImportDialog } from "@/components/import/csv-import-dialog";
import { AddPanel } from "@/components/common/add-panel";
import { EditPanel } from "@/components/common/edit-panel";
import { ListBreadcrumb } from "@/components/lists/list-breadcrumb";
import { ListMembershipDialog } from "@/components/lists/list-membership-dialog";
import { ListPanel } from "@/components/lists/list-panel";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import type { LeadPage, LeadRow } from "@/lib/leads/types";
import { mergeRowOrder } from "@/lib/lists/member-order-schema";
import { moveIdAfter, moveIdBefore } from "@/lib/lists/reorder";
import { folderForList } from "@/lib/lists/tree";
import type { AudienceList, ListTree } from "@/lib/lists/types";
import { slideOut } from "@/lib/slide-out";

interface LeadsWorkspaceProps {
  tree: ListTree;
  selectedList: AudienceList | null;
  data: LeadPage;
  q: string;
}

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
  fallback: string | null,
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
}: LeadsWorkspaceProps) {
  const router = useRouter();
  const autofill = useAutofill({
    kind: "leads",
    onRefresh: () => router.refresh(),
  });
  const [pending, startTransition] = useTransition();
  const [editLead, setEditLead] = useState<LeadRow | null>(null);
  const [profileLead, setProfileLead] = useState<LeadRow | null>(null);
  const [profileCompany, setProfileCompany] = useState<CompanyRow | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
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
  const orderedLeads = useMemo(() => {
    const byId = new Map(data.leads.map((lead) => [lead.id, lead]));
    return mergeRowOrder([...byId.keys()], order)
      .map((id) => byId.get(id))
      .filter((lead): lead is LeadRow => lead !== undefined);
  }, [data.leads, order]);

  const selectedLeads = data.leads.filter((lead) => selectedIds.has(lead.id));
  const singleSelected =
    selectedLeads.length === 1 ? selectedLeads[0] : null;
  // How many selected people are in each list; drives checked / indeterminate.
  const memberCounts = new Map<string, number>();
  for (const lead of selectedLeads) {
    for (const listId of lead.list_ids) {
      memberCounts.set(listId, (memberCounts.get(listId) ?? 0) + 1);
    }
  }

  /** Keeps only rows that are on this page, so stale ids never count. */
  function handleSelectionChange(next: Set<string>) {
    setDeleteError(null);
    const visible = new Set(data.leads.map((lead) => lead.id));
    setSelectedIds(new Set([...next].filter((id) => visible.has(id))));
  }

  const folder =
    selectedList === null ? null : folderForList(tree, selectedList);

  const emptyMessage =
    selectedList === null
      ? "Create a list first."
      : q.length > 0
        ? "No matches."
        : "No contacts in this list yet.";

  function clearSelection() {
    setSelectedIds(new Set());
  }

  function handleSearchCommit(next: string) {
    if (selectedList === null) return;

    const params = new URLSearchParams({
      list_id: selectedList.id,
      page: "1",
    });
    if (next.length > 0) params.set("q", next);

    startTransition(() => router.replace(`/leads?${params.toString()}`));
  }

  function handlePageChange(next: number) {
    if (selectedList === null) return;

    const params = new URLSearchParams({
      list_id: selectedList.id,
      page: String(next),
    });
    if (q.length > 0) params.set("q", q);

    startTransition(() => router.replace(`/leads?${params.toString()}`));
  }

  function handleSaved(saved: LeadRow) {
    // The dialog may have cleared fields autofill filled; the refreshed row is
    // authoritative, so drop its transient values.
    autofill.clearRow(saved.id);
    setEditLead(null);
    router.refresh();
  }

  async function handleBulkDelete() {
    setDeletePending(true);
    setDeleteError(null);
    // The rows leave as the delete is asked for, and return if it fails.
    const ids = selectedLeads.map((lead) => lead.id);
    const restore = await slideOut(ids);
    const fail = (message: string) => {
      restore();
      setDeleteError(message);
    };

    try {
      const response = await fetch("/api/leads/bulk", {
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

      if (result.blocked > 0 || result.failed > 0) {
        const parts = [`${result.deleted} deleted.`];
        if (result.blocked > 0) {
          parts.push(
            `${result.blocked} could not be deleted because they've already been emailed in a signal that is still running.`,
          );
        }
        if (result.failed > 0) {
          parts.push(`${result.failed} could not be deleted. Try again.`);
        }
        fail(parts.join(" "));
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

    const visibleIds = orderedLeads.map((lead) => lead.id);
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
    // A manual clear must not resurrect the value autofill put there: the
    // server now holds null, and the transient overlay would win again.
    if (saved === null || saved === "") {
      autofill.clearValue(`${leadId}:${field}`);
    }
    router.refresh();
    return saved;
  };

  return (
    <CompanyLogosProvider logos={data.logos}>
      <PopupDataProvider data={data.popups}>
      <SidebarSlot>
        <ListPanel
          type="leads"
          basePath="/leads"
          tree={tree}
          selectedListId={selectedList?.id ?? null}
        />
      </SidebarSlot>

      <div className="flex flex-col gap-3">
        <div className={TOP_ROW}>
          <h1 className="flex min-w-0 items-baseline gap-2 text-lg font-medium tracking-tight text-foreground">
            <ListBreadcrumb
              defaultLabel="Contacts"
              list={selectedList}
              folder={folder}
            />
          </h1>
          <div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
            <div className="w-full sm:w-72">
              <SearchInput
                value={q}
                onCommit={handleSearchCommit}
                pending={pending}
                label="Search contacts"
                placeholder="Search contacts"
                hideLabel
                inputClassName="placeholder:text-xs"
              />
            </div>
            <Button
              type="button"
              variant="brand"
              onClick={() => setAddOpen(true)}
              disabled={selectedList === null}
              className="h-[34px] shrink-0"
            >
              <PlusIcon aria-hidden="true" className="-ml-[2.5px]" />
              Add contact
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

        <DataTable
          columns={leadColumns}
          meta={{
            leads: {
              onSaveField: saveLeadField,
              onOpenLead: setProfileLead,
              companies: data.companies,
              onOpenCompany: setProfileCompany,
              autofillValues: autofill.values,
              autofillNotices: autofill.notices,
            },
          }}
          data={orderedLeads}
          page={data.page}
          pageSize={data.page_size}
          total={data.total}
          onPageChange={handlePageChange}
          emptyMessage={emptyMessage}
          headerActions={{
            full_name: (
              <HeaderAction
                disabled={singleSelected === null}
                onClick={() => {
                  if (singleSelected !== null) {
                    setEditLead(singleSelected);
                  }
                }}
              >
                <PencilIcon aria-hidden="true" />
                Edit
              </HeaderAction>
            ),
            phone: (
              <HeaderAction
                disabled={singleSelected === null}
                onClick={() => setMembershipOpen(true)}
              >
                <ListChecksIcon aria-hidden="true" />
                Lists
              </HeaderAction>
            ),
            company: (
              <HeaderAction
                disabled={autofill.running}
                onClick={() => {
                  void autofill.run(selectedLeads.map((lead) => lead.id));
                }}
              >
                <SparklesIcon aria-hidden="true" />
                {autofill.running ? <LoadingWord /> : "Autofill"}
              </HeaderAction>
            ),
            email: (
              <DeleteAction
                // A changed selection must be confirmed afresh.
                key={[...selectedIds].join()}
                disabled={deletePending}
                onConfirm={() => void handleBulkDelete()}
              />
            ),
          }}
          getRowId={(row) => row.id}
          selection={{
            selected: selectedIds,
            onChange: handleSelectionChange,
            getRowLabel: (lead) => lead.full_name,
          }}
          frozenColumn="full_name"
          rowReorder={{
            onReorder: handleReorder,
            disabled: selectedList === null || q.length > 0 || reorderPending,
          }}
        />

        <AddPanel
          kind="leads"
          open={addOpen}
          onOpenChange={setAddOpen}
          listId={selectedList?.id ?? ""}
          onAdded={() => router.refresh()}
          onImportCsv={() => setCsvOpen(true)}
        />

        <CsvImportDialog
          open={csvOpen}
          onOpenChange={setCsvOpen}
          kind="leads"
          listId={selectedList?.id ?? null}
          onImported={() => router.refresh()}
        />

        {editLead !== null ? (
          <EditPanel
            key={editLead.id}
            kind="leads"
            record={editLead}
            onClose={() => setEditLead(null)}
            onSaved={handleSaved}
          />
        ) : null}

        {profileLead !== null ? (
          <ContactProfileDialog
            key={profileLead.id}
            open
            onOpenChange={(open) => {
              if (!open) setProfileLead(null);
            }}
            kind="person"
            lead={profileLead}
            onNavigate={() => setProfileLead(null)}
            bio={profileLead.bio}
          />
        ) : null}

        {profileCompany !== null ? (
          <CompanyPopup
            company={profileCompany}
            onClose={() => setProfileCompany(null)}
          />
        ) : null}


        {membershipOpen ? (
          <ListMembershipDialog
            open
            onOpenChange={(open) => {
              if (!open) setMembershipOpen(false);
            }}
            tree={tree}
            memberIds={selectedLeads.map((lead) => lead.id)}
            memberCounts={memberCounts}
            audience="leads"
            onDone={handleMembershipDone}
          />
        ) : null}
      </div>
      </PopupDataProvider>
    </CompanyLogosProvider>
  );
}
