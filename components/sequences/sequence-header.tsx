"use client";

import { useState } from "react";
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
import { SequenceStatusBadge } from "@/components/sequences/sequence-status-badge";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { deleteSequenceDescription } from "@/lib/sequences/delete";
import type { SequenceRow } from "@/lib/sequences/types";
import { formatTemplateDate } from "@/lib/templates/format";

const GENERIC_ERROR = "Something went wrong. Try again.";

const PAUSED_NOTICE =
  "Sending is paused. Scheduled messages stay queued and will send after you resume.";

interface SequenceHeaderProps {
  sequence: SequenceRow;
}

/**
 * The identity and actions shared by every sequence tab: name, status,
 * created date, pause/resume, draft edit, and delete. The tab bar sits
 * directly under this.
 */
export function SequenceHeader({ sequence }: SequenceHeaderProps) {
  const router = useRouter();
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

      // A 404 means the sequence is already gone; treat it as success.
      if (!response.ok && response.status !== 404) {
        setDeleteError(await friendlyApiErrorResponse(response));
        return;
      }

      // Refresh as well as navigate: the dynamic route cache can otherwise
      // serve the list with the deleted row for up to 30 seconds.
      router.push("/sequences");
      router.refresh();
    } catch {
      setDeleteError(GENERIC_ERROR);
    } finally {
      setDeletePending(false);
    }
  }

  return (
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
            <Button asChild variant="outline" size="sm">
              <Link href={`/sequences/${sequence.id}/edit`}>
                <PencilIcon aria-hidden="true" />
                Edit
              </Link>
            </Button>
          ) : null}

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

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteOpen(false);
            setDeleteError(null);
          }
        }}
        title={`Delete ${sequence.name}?`}
        description={
          deleteError ?? deleteSequenceDescription(sequence.status)
        }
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
