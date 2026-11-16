"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  Trash2Icon,
} from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { SequencePerformance } from "@/components/sequences/sequence-performance";
import { SequenceStatusBadge } from "@/components/sequences/sequence-status-badge";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { currentStateLabel } from "@/lib/sequences/state";
import type { SequenceDetail as SequenceDetailData } from "@/lib/sequences/types";
import { formatTemplateDate } from "@/lib/templates/format";

const GENERIC_ERROR = "Something went wrong. Try again.";

const DELETE_DESCRIPTION =
  "This permanently deletes the draft and its steps. This cannot be undone.";

const LOCKED_NOTICE =
  "Steps and settings are locked after launch. Pause and resume are still available.";

const PAUSED_NOTICE =
  "Sending is paused. Scheduled messages stay queued and will send after you resume.";

export interface SequenceAudienceList {
  id: string;
  name: string | null;
}

interface SequenceDetailProps {
  detail: SequenceDetailData;
  /** Resolved from the sequence's mailbox id by the server page. */
  senderAddress: string | null;
  /** Audience list names, falling back to ids the server page could not name. */
  audienceLists: SequenceAudienceList[];
}

const WEEKDAY_LABELS: Record<number, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
};

function formatWindowDays(days: readonly number[]): string {
  const unique = [...new Set(days)].sort((a, b) => a - b);
  if (unique.length === 0) return "—";

  const labels = unique.map((day) => WEEKDAY_LABELS[day] ?? String(day));
  if (labels.join(",") === "Mon,Tue,Wed,Thu,Fri") return "Mon–Fri";
  return labels.join(", ");
}

/** Postgres returns "HH:MM:SS"; the overview only needs hours and minutes. */
function formatTimeOfDay(value: string): string {
  const trimmed = value.trim();
  return trimmed.length >= 5 ? trimmed.slice(0, 5) : trimmed;
}

function stepLabel(index: number): string {
  return index === 0 ? "Opener" : `Follow-up ${index}`;
}

function waitLabel(index: number, days: number): string {
  if (index === 0) return "Sends first";
  return `${days} ${days === 1 ? "day" : "days"} after previous`;
}

function OverviewField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-gray-700">{children}</dd>
    </div>
  );
}

export function SequenceDetail({
  detail,
  senderAddress,
  audienceLists,
}: SequenceDetailProps) {
  const router = useRouter();
  const { sequence, steps, metrics, current_state } = detail;
  const paused = sequence.status === "active" && sequence.paused_at !== null;

  const [actionPending, setActionPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleTogglePause() {
    if (sequence.status !== "active") return;

    const action = paused ? "resume" : "pause";
    setActionPending(true);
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
      setActionPending(false);
    }
  }

  async function handleDelete() {
    setDeletePending(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/sequences/${sequence.id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      // A 404 means the draft is already gone; treat it as success.
      if (!response.ok && response.status !== 404) {
        setDeleteError(await friendlyApiErrorResponse(response));
        return;
      }

      router.push("/sequences");
    } catch {
      setDeleteError(GENERIC_ERROR);
    } finally {
      setDeletePending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 border-b border-gray-200 pb-3">
        <Link
          href="/sequences"
          className="inline-flex w-fit items-center gap-1 text-sm text-gray-600 transition-colors hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          All sequences
        </Link>

        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-medium tracking-tight text-black">
              {sequence.name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-600">
              <span className="min-w-0 truncate">{sequence.category}</span>
              <span aria-hidden="true" className="text-gray-400">
                ·
              </span>
              <SequenceStatusBadge
                status={sequence.status}
                pausedAt={sequence.paused_at}
              />
              <span aria-hidden="true" className="text-gray-400">
                ·
              </span>
              <span className="whitespace-nowrap">
                Created {formatTemplateDate(sequence.created_at)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sequence.status === "active" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={actionPending}
                onClick={() => {
                  void handleTogglePause();
                }}
              >
                {paused ? (
                  <PlayIcon aria-hidden="true" />
                ) : (
                  <PauseIcon aria-hidden="true" />
                )}
                {actionPending ? "Working..." : paused ? "Resume" : "Pause"}
              </Button>
            ) : null}

            {sequence.status === "draft" ? (
              <>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/sequences/${sequence.id}/edit`}>
                    <PencilIcon aria-hidden="true" />
                    Edit
                  </Link>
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
              </>
            ) : null}
          </div>
        </div>
      </div>

      {actionError !== null ? (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {actionError}
        </p>
      ) : null}

      {paused ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {PAUSED_NOTICE}
        </div>
      ) : null}

      {sequence.status !== "draft" ? (
        <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
          {LOCKED_NOTICE}
        </div>
      ) : null}

      <section className="rounded-lg border border-gray-200 bg-white p-4">
        <h2 className="text-sm font-medium text-black">Overview</h2>
        <dl className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <OverviewField label="Sender mailbox">
            {senderAddress === null ? (
              "—"
            ) : (
              <span className="break-all">{senderAddress}</span>
            )}
          </OverviewField>
          <OverviewField label="Sending days">
            {formatWindowDays(sequence.window_days)}
          </OverviewField>
          <OverviewField label="Window">
            {`${formatTimeOfDay(sequence.window_start)}–${formatTimeOfDay(
              sequence.window_end,
            )}`}
          </OverviewField>
          <OverviewField label="Timezone">
            <span className="break-all">{sequence.timezone}</span>
          </OverviewField>
          <OverviewField label="Audience lists">
            {audienceLists.length === 0 ? (
              "—"
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {audienceLists.map((list) => (
                  <li
                    key={list.id}
                    className="max-w-full truncate rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-700"
                  >
                    {list.name ?? list.id}
                  </li>
                ))}
              </ul>
            )}
          </OverviewField>
          <OverviewField label="Current state">
            {currentStateLabel(current_state)}
          </OverviewField>
          <OverviewField label="Opt-out line">
            {sequence.include_optout ? "Included" : "Not included"}
          </OverviewField>
        </dl>
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-4">
        <h2 className="text-sm font-medium text-black">Steps</h2>
        {steps.length === 0 ? (
          <p className="mt-3 text-sm text-gray-500">No steps yet.</p>
        ) : (
          <ol className="mt-3 divide-y divide-gray-200">
            {steps.map((step, index) => (
              <li
                key={step.id}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0"
              >
                <span
                  aria-hidden="true"
                  className="text-sm font-medium tabular-nums text-gray-400"
                >
                  {index + 1}.
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-black">
                    {stepLabel(index)}
                  </p>
                  <p className="truncate text-sm text-gray-600">
                    {step.template_name ?? "Custom"}
                  </p>
                </div>
                <span className="text-sm text-gray-500">
                  {waitLabel(index, step.days_after_previous)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <SequencePerformance
        metrics={metrics}
        activeEnrollments={detail.active_enrollments}
        totalEnrollments={detail.total_enrollments}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteOpen(false);
            setDeleteError(null);
          }
        }}
        title={`Delete ${sequence.name}?`}
        description={deleteError ?? DELETE_DESCRIPTION}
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
