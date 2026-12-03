"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  LinkIcon,
  ListChecksIcon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import {
  ContactProfileDialog,
  ProfileEmptyValue,
  type ProfileDetail,
} from "@/components/common/contact-profile-dialog";
import { DataTable } from "@/components/common/data-table";
import { SearchInput } from "@/components/common/search-input";
import { SelectionToolbar } from "@/components/common/selection-toolbar";
import { useAutofill } from "@/components/common/use-autofill";
import {
  leadColumns,
  type LeadFieldSave,
  type LeadInlineField,
} from "@/components/leads/lead-columns";
import { LeadDialog } from "@/components/leads/lead-dialog";
import { ImportLeadDialog } from "@/components/leads/import-lead-dialog";
import { CsvImportDialog } from "@/components/import/csv-import-dialog";
import { ListBreadcrumb } from "@/components/lists/list-breadcrumb";
import { ListMembershipDialog } from "@/components/lists/list-membership-dialog";
import { ListPanel } from "@/components/lists/list-panel";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import type { LeadImportResult } from "@/lib/import/types";
import type { LeadPage, LeadRow } from "@/lib/leads/types";
import { mergeRowOrder } from "@/lib/lists/member-order-schema";
import { moveIdAfter, moveIdBefore } from "@/lib/lists/reorder";
import { flattenLists, folderForList } from "@/lib/lists/tree";
import type { AudienceList, ListTree } from "@/lib/lists/types";

interface LeadsWorkspaceProps {
  tree: ListTree;
  selectedList: AudienceList | null;
  data: LeadPage;
  q: string;
  pageSize: number;
}

type LeadDialogState =
  | { mode: "create"; prefill: LeadImportResult | null; prefillKey: number }
  | { mode: "edit"; lead: LeadRow };

interface BulkDeleteResponse {
  deleted: number;
  blocked: number;
  failed: number;
}

const GENERIC_ERROR = "Something went wrong. Try again.";

function leadProfileDetails(lead: LeadRow): ProfileDetail[] {
  return [
    {
      label: "Email",
      value:
        lead.email === null ? (
          <ProfileEmptyValue />
        ) : (
          <a
            href={`mailto:${lead.email}`}
            className="whitespace-nowrap text-brand hover:underline"
          >
            {lead.email}
          </a>
        ),
    },
    {
      label: "Company",
      value: lead.company === null ? <ProfileEmptyValue /> : lead.company,
    },
    {
      label: "Job title",
      value: lead.job_title === null ? <ProfileEmptyValue /> : lead.job_title,
    },
    {
      label: "Location",
      value: lead.location === null ? <ProfileEmptyValue /> : lead.location,
    },
    {
      label: "LinkedIn",
      value:
        lead.linkedin_url === null ? (
          <ProfileEmptyValue />
        ) : (
          <a
            href={lead.linkedin_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand hover:underline"
          >
            LinkedIn
          </a>
        ),
    },
  ];
}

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
  pageSize,
}: LeadsWorkspaceProps) {
  const router = useRouter();
  const autofill = useAutofill({
    kind: "leads",
    onRefresh: () => router.refresh(),
  });
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<LeadDialogState | null>(null);
  const [profileLead, setProfileLead] = useState<LeadRow | null>(null);
  // Bios generated this session, keyed by lead id, so reopening a card shows
  // them immediately even before the refreshed server row arrives.
  const [generatedBios, setGeneratedBios] = useState<
    ReadonlyMap<string, string>
  >(() => new Map());
  const [importOpen, setImportOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [membershipOpen, setMembershipOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const [reorderPending, setReorderPending] = useState(false);
  const [reorderError, setReorderError] = useState<string | null>(null);

  // The row order shown after an optimistic drop. It is cleared on failure and
  // whenever the workspace remounts for a different list, search, or page.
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
        : "No people in this list yet.";

  function clearSelection() {
    setSelectedIds(new Set());
  }

  function openCreate() {
    if (selectedList === null) return;
    setDialog({ mode: "create", prefill: null, prefillKey: Date.now() });
  }

  function handleSearchCommit(next: string) {
    if (selectedList === null) return;

    const params = new URLSearchParams({
      list_id: selectedList.id,
      page: "1",
    });
    if (next.length > 0) params.set("q", next);
    params.set("page_size", String(pageSize));

    startTransition(() => router.replace(`/leads?${params.toString()}`));
  }

  function handlePageChange(next: number) {
    if (selectedList === null) return;

    const params = new URLSearchParams({
      list_id: selectedList.id,
      page: String(next),
    });
    if (q.length > 0) params.set("q", q);
    params.set("page_size", String(pageSize));

    startTransition(() => router.replace(`/leads?${params.toString()}`));
  }

  function handlePageSizeChange(next: number) {
    if (selectedList === null) return;

    const params = new URLSearchParams({
      list_id: selectedList.id,
      page: "1",
    });
    if (q.length > 0) params.set("q", q);
    params.set("page_size", String(next));

    startTransition(() => router.replace(`/leads?${params.toString()}`));
  }

  function handleSaved(saved: LeadRow) {
    const previous = dialog;
    // The dialog may have cleared fields autofill filled; the refreshed row
    // is authoritative, so drop its transient values.
    autofill.clearRow(saved.id);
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
        router.push(`/leads?list_id=${first.id}&page_size=${pageSize}`);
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
            `${result.blocked} could not be deleted because they've already been emailed in a sequence that is still running.`,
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
    <>
      <SidebarSlot>
        <ListPanel
          type="leads"
          basePath="/leads"
          tree={tree}
          selectedListId={selectedList?.id ?? null}
          pageSize={pageSize}
        />
      </SidebarSlot>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-200 pb-3">
          <h1 className="flex min-w-0 items-baseline gap-2 text-lg font-medium tracking-tight text-black">
            <ListBreadcrumb
              defaultLabel="People"
              list={selectedList}
              folder={folder}
            />
          </h1>
          <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
            <div className="w-full sm:w-72">
              <SearchInput
                value={q}
                onCommit={handleSearchCommit}
                pending={pending}
                label="Search people"
                placeholder="Search by name, email, company, title, or location"
                hideLabel
                inputClassName="placeholder:text-xs"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setImportOpen(true)}
              disabled={selectedList === null}
              className="shrink-0"
            >
              <LinkIcon aria-hidden="true" />
              Import lead
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCsvOpen(true)}
              disabled={selectedList === null}
              className="shrink-0"
            >
              <UploadIcon aria-hidden="true" />
              Import CSV
            </Button>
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
              onClick={() => setMembershipOpen(true)}
            >
              <ListChecksIcon aria-hidden="true" />
              Lists
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={autofill.running}
              onClick={() => {
                void autofill.run(selectedLeads.map((lead) => lead.id));
              }}
            >
              <SparklesIcon aria-hidden="true" />
              {autofill.running ? "Autofilling..." : "Autofill"}
            </Button>
        </SelectionToolbar>

        {autofill.error !== null ? (
          <p role="alert" className="text-sm text-destructive">
            {autofill.error}
          </p>
        ) : null}

        {reorderError !== null ? (
          <p role="alert" className="text-sm text-destructive">
            {reorderError}
          </p>
        ) : null}

        <DataTable
          columns={leadColumns({
            onSaveField: saveLeadField,
            onOpenLead: setProfileLead,
            autofillValues: autofill.values,
            autofillNotices: autofill.notices,
          })}
          data={orderedLeads}
          page={data.page}
          pageSize={pageSize}
          total={data.total}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
          emptyMessage={emptyMessage}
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

        <ImportLeadDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          onImported={(result) => {
            setImportOpen(false);
            setDialog({
              mode: "create",
              prefill: result,
              prefillKey: Date.now(),
            });
          }}
        />

        <CsvImportDialog
          open={csvOpen}
          onOpenChange={setCsvOpen}
          kind="leads"
          listId={selectedList?.id ?? null}
          onImported={() => router.refresh()}
        />

        {dialog !== null ? (
          <LeadDialog
            key={
              dialog.mode === "create" ? dialog.prefillKey : dialog.lead.id
            }
            open
            onOpenChange={(open) => {
              if (!open) setDialog(null);
            }}
            mode={dialog.mode}
            lead={dialog.mode === "edit" ? dialog.lead : null}
            initial={dialog.mode === "create" ? dialog.prefill : null}
            tree={tree}
            currentListId={selectedList?.id ?? null}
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
            id={profileLead.id}
            name={profileLead.full_name}
            bio={generatedBios.get(profileLead.id) ?? profileLead.bio}
            details={leadProfileDetails(profileLead)}
            onBioGenerated={(bio) =>
              setGeneratedBios((current) => {
                const next = new Map(current);
                next.set(profileLead.id, bio);
                return next;
              })
            }
            onEdit={() => {
              const lead = profileLead;
              setProfileLead(null);
              setDialog({ mode: "edit", lead });
            }}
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
    </>
  );
}
