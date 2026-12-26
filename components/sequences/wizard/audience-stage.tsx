"use client";

import { LoadingWord } from "@/components/common/loading-word";
import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Loader2Icon } from "lucide-react";

import { DataTable } from "@/components/common/data-table";
import { SearchInput } from "@/components/common/search-input";
import { Button } from "@/components/ui/button";
import { folderNameForList, flattenLists } from "@/lib/lists/tree";
import type { ListTree } from "@/lib/lists/types";
import { DEFAULT_PAGE_SIZE, isPageSizeOption } from "@/lib/pagination";
import {
  getPageSizeServerSnapshot,
  getPageSizeSnapshot,
  rememberPageSize,
  subscribeToPageSize,
} from "@/lib/pagination-preference-client";
import type {
  AudienceClassification,
  AudienceEntry,
} from "@/lib/sequences/types";

import { audienceColumns } from "./audience-columns";
import { AudienceListPicker } from "./audience-list-picker";
import { AUDIENCE_BUCKET_LABEL, isSelectableBucket } from "./wizard-utils";

export interface AudienceStageErrors {
  name?: string;
  audience?: string;
  form?: string;
}

interface AudienceStageProps {
  errors: AudienceStageErrors;
  listTree: ListTree;
  activeListId: string | null;
  onChooseList: (listId: string) => void;
  classification: AudienceClassification | null;
  classificationLoading: boolean;
  classificationError: string | null;
  onRetryClassification: () => void;
  selectedLeadIds: ReadonlySet<string>;
  onSelectionChange: (ids: Set<string>) => void;
}

function matchesQuery(entry: AudienceEntry, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;

  const lead = entry.lead;
  return (
    lead.full_name.toLowerCase().includes(needle) ||
    (lead.email ?? "").toLowerCase().includes(needle) ||
    (lead.company ?? "").toLowerCase().includes(needle) ||
    (lead.job_title ?? "").toLowerCase().includes(needle)
  );
}

/**
 * Stage 1: a list picker popup and the familiar People table for selecting
 * exactly who the sequence emails. The sequence name is edited in the wizard
 * header. Selection starts empty and is kept when the user switches lists, so
 * the audience can span several lists.
 */
export function AudienceStage({
  errors,
  listTree,
  activeListId,
  onChooseList,
  classification,
  classificationLoading,
  classificationError,
  onRetryClassification,
  selectedLeadIds,
  onSelectionChange,
}: AudienceStageProps) {
  const [query, setQuery] = useState("");
  // Page state carries the list it belongs to, so switching lists resets to
  // page 1 without an effect (and without a render cascade).
  const [pageState, setPageState] = useState<{
    listId: string | null;
    page: number;
  }>({ listId: activeListId, page: 1 });
  const [pickerOpen, setPickerOpen] = useState(false);

  // The footer picker writes a cookie; this table subscribes so it follows a
  // choice made on another table without a remount or an effect.
  const rememberedPageSize = useSyncExternalStore(
    subscribeToPageSize,
    getPageSizeSnapshot,
    getPageSizeServerSnapshot,
  );
  const pageSize = rememberedPageSize ?? DEFAULT_PAGE_SIZE;

  const lists = useMemo(() => flattenLists(listTree), [listTree]);
  const activeList =
    lists.find((list) => list.id === activeListId) ?? null;
  const activeFolder =
    activeList === null ? null : folderNameForList(listTree, activeList);

  const filtered = useMemo(
    () =>
      (classification?.entries ?? [])
        .filter((entry) => matchesQuery(entry, query))
        .sort((a, b) =>
          a.lead.full_name.localeCompare(b.lead.full_name, undefined, {
            sensitivity: "base",
          }),
        ),
    [classification, query],
  );

  const page =
    pageState.listId === activeListId ? pageState.page : 1;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageRows = filtered.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  function handleQuery(value: string) {
    setQuery(value);
    setPageState({ listId: activeListId, page: 1 });
  }

  function handlePageChange(page: number) {
    setPageState({ listId: activeListId, page });
  }

  function handlePageSizeChange(next: number) {
    if (!isPageSizeOption(next)) return;
    rememberPageSize(next);
    setPageState({ listId: activeListId, page: 1 });
  }

  const columns = useMemo(() => audienceColumns(), []);
  const selection = useMemo(
    () => ({
      selected: selectedLeadIds,
      onChange: onSelectionChange,
      getRowLabel: (entry: AudienceEntry) => entry.lead.full_name,
      isRowSelectable: (entry: AudienceEntry) =>
        isSelectableBucket(entry.bucket),
    }),
    [selectedLeadIds, onSelectionChange],
  );

  const counts = classification?.counts ?? null;

  return (
    <div className="flex flex-col gap-4">
      <section
        aria-labelledby="audience-leads-heading"
        className="py-1"
        aria-busy={classificationLoading}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <h2
              id="audience-leads-heading"
              className="text-sm font-medium text-foreground"
            >
              Audience
            </h2>
            {activeList !== null ? (
              <p className="text-xs text-muted-foreground">
                {`${activeFolder === null ? "" : `${activeFolder} / `}${
                  activeList.name
                }, ${activeList.member_count ?? 0} ${
                  (activeList.member_count ?? 0) === 1 ? "member" : "members"
                }`}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="text-sm text-foreground/90 tabular-nums">
              {selectedLeadIds.size} selected
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPickerOpen(true)}
            >
              {activeList === null ? "Choose list" : "Change list"}
            </Button>
          </div>
        </div>

        {activeListId === null ? (
          lists.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              <Link href="/leads" className="text-brand underline">
                Create a list from Contacts
              </Link>{" "}
              first.
            </p>
          ) : null
        ) : classificationLoading && classification === null ? (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"
          >
            <Loader2Icon aria-hidden="true" className="size-4 animate-spin" />
            <LoadingWord />
          </div>
        ) : classificationError !== null ? (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            <span>{classificationError}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetryClassification}
            >
              Retry
            </Button>
          </div>
        ) : classification !== null ? (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="w-full max-w-sm">
                <SearchInput
                  value={query}
                  onCommit={handleQuery}
                  placeholder="Search name, email, or company"
                  label="Search contacts"
                  hideLabel
                />
              </div>
              {counts !== null ? (
                <p className="text-xs text-muted-foreground">
                  {(["included", "warned", "blocked"] as const)
                    .map(
                      (bucket) =>
                        `${counts[bucket]} ${AUDIENCE_BUCKET_LABEL[
                          bucket
                        ].toLowerCase()}`,
                    )
                    .join(", ")}
                </p>
              ) : null}
            </div>

            <div className="mt-3">
              <DataTable
                columns={columns}
                data={pageRows}
                page={safePage}
                pageSize={pageSize}
                total={filtered.length}
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
                emptyMessage={
                  query.trim() === ""
                    ? "This list has no contacts."
                    : `No contacts match “${query.trim()}”.`
                }
                getRowId={(entry) => entry.lead.id}
                selection={selection}
              />
            </div>
          </>
        ) : null}

        {errors.audience !== undefined ? (
          <p className="mt-3 text-xs text-destructive">{errors.audience}</p>
        ) : null}
      </section>

      {errors.form !== undefined ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {errors.form}
        </div>
      ) : null}

      <AudienceListPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        listTree={listTree}
        activeListId={activeListId}
        onChoose={onChooseList}
      />
    </div>
  );
}
