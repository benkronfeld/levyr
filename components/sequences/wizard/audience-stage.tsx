"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2Icon } from "lucide-react";

import { SearchInput } from "@/components/common/search-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listGroups } from "@/lib/lists/tree";
import type { ListTree } from "@/lib/lists/types";
import {
  SEQUENCE_CATEGORY_MAX,
  SEQUENCE_NAME_MAX,
} from "@/lib/sequences/schema";
import type {
  AudienceBucket,
  AudienceClassification,
  AudienceEntry,
} from "@/lib/sequences/types";

import {
  AUDIENCE_BUCKET_LABEL,
  AUDIENCE_BUCKET_ORDER,
  isSelectableBucket,
  readReasonLabel,
} from "./wizard-utils";

export interface AudienceStageErrors {
  name?: string;
  category?: string;
  audience?: string;
  form?: string;
}

interface AudienceStageProps {
  name: string;
  category: string;
  onNameChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  errors: AudienceStageErrors;
  listTree: ListTree;
  listIds: readonly string[];
  onToggleList: (listId: string) => void;
  classification: AudienceClassification | null;
  classificationLoading: boolean;
  classificationError: string | null;
  onRetryClassification: () => void;
  selectedLeadIds: ReadonlySet<string>;
  onToggleLead: (leadId: string) => void;
  onSetGroupSelection: (bucket: AudienceBucket, selected: boolean) => void;
}

function matchesQuery(entry: AudienceEntry, query: string): boolean {
  if (query === "") return true;
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;

  const lead = entry.lead;
  return (
    lead.full_name.toLowerCase().includes(needle) ||
    lead.email.toLowerCase().includes(needle) ||
    (lead.company ?? "").toLowerCase().includes(needle) ||
    (lead.job_title ?? "").toLowerCase().includes(needle)
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (message === undefined) return null;
  return (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  );
}

/** Stage 1: name/category, lead-list picker, and per-lead classification. */
export function AudienceStage({
  name,
  category,
  onNameChange,
  onCategoryChange,
  errors,
  listTree,
  listIds,
  onToggleList,
  classification,
  classificationLoading,
  classificationError,
  onRetryClassification,
  selectedLeadIds,
  onToggleLead,
  onSetGroupSelection,
}: AudienceStageProps) {
  const nameId = useId();
  const nameErrorId = useId();
  const categoryId = useId();
  const categoryErrorId = useId();
  const audienceErrorId = useId();

  const [query, setQuery] = useState("");

  const groups = useMemo(() => listGroups(listTree), [listTree]);
  const hasLists = groups.some((group) => group.lists.length > 0);

  const filteredBuckets = useMemo(() => {
    if (classification === null) return null;
    return AUDIENCE_BUCKET_ORDER.map((bucket) => ({
      bucket,
      entries: classification.buckets[bucket].filter((entry) =>
        matchesQuery(entry, query),
      ),
    }));
  }, [classification, query]);

  const hasMatches =
    filteredBuckets !== null &&
    filteredBuckets.some((group) => group.entries.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <section
        aria-labelledby="audience-details-heading"
        className="rounded-lg border border-gray-200 bg-white p-5"
      >
        <h2
          id="audience-details-heading"
          className="text-sm font-medium text-black"
        >
          Sequence details
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={nameId}>Name</Label>
            <Input
              id={nameId}
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
              placeholder="e.g. Q1 informational interviews"
              maxLength={SEQUENCE_NAME_MAX}
              autoComplete="off"
              aria-invalid={errors.name !== undefined}
              aria-describedby={
                errors.name !== undefined ? nameErrorId : undefined
              }
            />
            <FieldError id={nameErrorId} message={errors.name} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={categoryId}>Category</Label>
            <Input
              id={categoryId}
              value={category}
              onChange={(event) => onCategoryChange(event.target.value)}
              placeholder="e.g. Informational Interviews"
              maxLength={SEQUENCE_CATEGORY_MAX}
              autoComplete="off"
              aria-invalid={errors.category !== undefined}
              aria-describedby={
                errors.category !== undefined ? categoryErrorId : undefined
              }
            />
            <FieldError id={categoryErrorId} message={errors.category} />
          </div>
        </div>
      </section>

      <section
        aria-labelledby="audience-lists-heading"
        className="rounded-lg border border-gray-200 bg-white p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="audience-lists-heading"
            className="text-sm font-medium text-black"
          >
            Lead lists
          </h2>
          <span className="text-xs text-gray-500">
            {listIds.length} {listIds.length === 1 ? "list" : "lists"} selected
          </span>
        </div>

        {hasLists ? (
          <div className="mt-3 space-y-4">
            {groups.map((group) => (
              <div key={group.key}>
                <p className="text-xs font-medium tracking-wide text-gray-500 uppercase">
                  {group.label}
                </p>
                <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                  {group.lists.map((list) => {
                    const checkboxId = `sequence-list-${list.id}`;
                    return (
                      <label
                        key={list.id}
                        htmlFor={checkboxId}
                        className="flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-gray-50"
                      >
                        <Checkbox
                          id={checkboxId}
                          checked={listIds.includes(list.id)}
                          onCheckedChange={() => onToggleList(list.id)}
                          className="mt-0.5"
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-sm text-black">
                            {list.name}
                          </span>
                          <span className="block text-xs text-gray-500">
                            {list.member_count ?? 0}{" "}
                            {(list.member_count ?? 0) === 1
                              ? "member"
                              : "members"}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-gray-600">
            No lead lists yet.{" "}
            <Link href="/leads" className="text-brand underline">
              Create a list from Leads
            </Link>{" "}
            first.
          </p>
        )}
      </section>

      <section
        aria-labelledby="audience-leads-heading"
        className="rounded-lg border border-gray-200 bg-white p-5"
        aria-busy={classificationLoading}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="audience-leads-heading"
              className="text-sm font-medium text-black"
            >
              Leads
            </h2>
            <p className="text-xs text-gray-500">
              Included and warned leads are selectable. Blocked and suppressed
              leads cannot be enrolled.
            </p>
          </div>
          <span className="text-sm text-gray-700 tabular-nums">
            {selectedLeadIds.size} selected
          </span>
        </div>

        {listIds.length === 0 ? (
          <p className="mt-4 text-sm text-gray-600">
            Choose at least one lead list to load its leads.
          </p>
        ) : (
          <>
            <div className="mt-3 max-w-sm">
              <SearchInput
                value={query}
                onCommit={setQuery}
                placeholder="Search name, email, or company"
                label="Search leads"
                hideLabel
              />
            </div>

            {classificationError !== null ? (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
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
            ) : null}

            {classificationLoading && classification === null ? (
              <div
                role="status"
                className="mt-4 flex items-center gap-2 text-sm text-gray-600"
              >
                <Loader2Icon
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
                Classifying leads…
              </div>
            ) : null}

            {filteredBuckets !== null ? (
              hasMatches ? (
                <div className="mt-4 space-y-5">
                  {filteredBuckets.map(({ bucket, entries }) =>
                    entries.length === 0 && query !== "" ? null : (
                      <AudienceGroup
                        key={bucket}
                        bucket={bucket}
                        entries={entries}
                        selectedLeadIds={selectedLeadIds}
                        onToggleLead={onToggleLead}
                        onSetGroupSelection={onSetGroupSelection}
                      />
                    ),
                  )}
                </div>
              ) : query !== "" ? (
                <p className="mt-4 text-sm text-gray-600">
                  No leads match “{query}”.
                </p>
              ) : (
                <p className="mt-4 text-sm text-gray-600">
                  The selected lists have no leads.
                </p>
              )
            ) : null}
          </>
        )}

        {errors.audience !== undefined ? (
          <p id={audienceErrorId} className="mt-3 text-xs text-destructive">
            {errors.audience}
          </p>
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
    </div>
  );
}

interface AudienceGroupProps {
  bucket: AudienceBucket;
  entries: readonly AudienceEntry[];
  selectedLeadIds: ReadonlySet<string>;
  onToggleLead: (leadId: string) => void;
  onSetGroupSelection: (bucket: AudienceBucket, selected: boolean) => void;
}

function AudienceGroup({
  bucket,
  entries,
  selectedLeadIds,
  onToggleLead,
  onSetGroupSelection,
}: AudienceGroupProps) {
  const selectable = isSelectableBucket(bucket);
  const groupId = `audience-group-${bucket}`;

  const selectedInGroup = entries.filter((entry) =>
    selectedLeadIds.has(entry.lead.id),
  ).length;
  const allSelected =
    selectable && entries.length > 0 && selectedInGroup === entries.length;
  const someSelected = selectable && selectedInGroup > 0;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Checkbox
          checked={allSelected ? true : someSelected ? "indeterminate" : false}
          disabled={!selectable || entries.length === 0}
          onCheckedChange={(value) =>
            onSetGroupSelection(bucket, value === true)
          }
          aria-label={
            selectable
              ? `Select all ${AUDIENCE_BUCKET_LABEL[bucket]} leads`
              : `${AUDIENCE_BUCKET_LABEL[bucket]} leads cannot be selected`
          }
        />
        <h3 id={groupId} className="text-sm font-medium text-black">
          {AUDIENCE_BUCKET_LABEL[bucket]}
        </h3>
        <span className="text-xs text-gray-500 tabular-nums">
          {entries.length}
        </span>
        {selectable ? (
          <span className="text-xs text-gray-500 tabular-nums">
            · {selectedInGroup} selected
          </span>
        ) : null}
      </div>

      {entries.length === 0 ? (
        <p className="mt-1.5 pl-7 text-sm text-gray-500">
          Nothing in this group.
        </p>
      ) : (
        <ul className="mt-1.5 divide-y divide-gray-100 border-y border-gray-100">
          {entries.map((entry) => {
            const checkboxId = `audience-lead-${entry.lead.id}`;
            const checked = selectedLeadIds.has(entry.lead.id);
            return (
              <li key={entry.lead.id}>
                <div className="flex items-start gap-2.5 px-1 py-2">
                  <Checkbox
                    id={checkboxId}
                    checked={checked}
                    disabled={!selectable}
                    onCheckedChange={() => onToggleLead(entry.lead.id)}
                    className="mt-0.5"
                  />
                  <label
                    htmlFor={checkboxId}
                    className={
                      selectable
                        ? "min-w-0 flex-1 cursor-pointer"
                        : "min-w-0 flex-1 cursor-not-allowed"
                    }
                  >
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="truncate text-sm font-medium text-black">
                        {entry.lead.full_name}
                      </span>
                      <span className="truncate text-xs text-gray-500">
                        {entry.lead.email}
                      </span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500">
                      {entry.lead.company !== null ? (
                        <span>{entry.lead.company}</span>
                      ) : null}
                      {entry.lead.job_title !== null ? (
                        <span>· {entry.lead.job_title}</span>
                      ) : null}
                      {!selectable || bucket === "warned" ? (
                        <span
                          className={
                            bucket === "warned"
                              ? "text-amber-700"
                              : "text-gray-500"
                          }
                        >
                          · {readReasonLabel(entry)}
                        </span>
                      ) : null}
                    </span>
                  </label>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
