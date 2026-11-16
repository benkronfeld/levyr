"use client";

import Link from "next/link";
import { MoreHorizontalIcon } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import { SequencePerformanceSummary } from "@/components/sequences/sequence-performance";
import { SequenceStatusBadge } from "@/components/sequences/sequence-status-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { currentStateLabel } from "@/lib/sequences/state";
import type { SequenceListRow } from "@/lib/sequences/types";
import { formatTemplateDate } from "@/lib/templates/format";

export interface SequenceColumnActions {
  /** Pause when running; resume when paused. Only active rows have this. */
  onTogglePause: (sequence: SequenceListRow) => void;
  /** Opens the delete confirmation in the workspace. Draft rows only. */
  onDelete: (sequence: SequenceListRow) => void;
  /** The row whose pause/resume request is in flight. */
  busyId: string | null;
}

export function sequenceColumns({
  onTogglePause,
  onDelete,
  busyId,
}: SequenceColumnActions): ColumnDef<SequenceListRow, unknown>[] {
  return [
    {
      id: "name",
      accessorKey: "name",
      header: "Name",
      enableSorting: false,
      cell: ({ row }) => (
        <Link
          href={`/sequences/${row.original.id}`}
          className="block max-w-[16rem] truncate font-medium text-black hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      id: "category",
      accessorKey: "category",
      header: "Category",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="block max-w-[10rem] truncate text-gray-600">
          {row.original.category}
        </span>
      ),
    },
    {
      id: "status",
      accessorKey: "status",
      header: "Status",
      enableSorting: false,
      cell: ({ row }) => (
        <SequenceStatusBadge
          status={row.original.status}
          pausedAt={row.original.paused_at}
        />
      ),
    },
    {
      id: "current_state",
      header: "Current state",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-gray-600">
          {currentStateLabel(row.original.current_state)}
        </span>
      ),
    },
    {
      id: "created_at",
      accessorKey: "created_at",
      header: "Created",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-gray-600">
          {formatTemplateDate(row.original.created_at)}
        </span>
      ),
    },
    {
      id: "performance",
      header: "Performance",
      enableSorting: false,
      cell: ({ row }) => (
        <SequencePerformanceSummary metrics={row.original.metrics} />
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      cell: ({ row }) => {
        const sequence = row.original;
        const paused =
          sequence.status === "active" && sequence.paused_at !== null;
        const busy = busyId === sequence.id;

        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${sequence.name}`}
                disabled={busy}
              >
                <MoreHorizontalIcon aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={`/sequences/${sequence.id}`}>Open</Link>
              </DropdownMenuItem>
              {sequence.status === "draft" ? (
                <DropdownMenuItem asChild>
                  <Link href={`/sequences/${sequence.id}/edit`}>Edit</Link>
                </DropdownMenuItem>
              ) : null}
              {sequence.status === "active" ? (
                <DropdownMenuItem
                  disabled={busy}
                  onSelect={() => onTogglePause(sequence)}
                >
                  {paused ? "Resume" : "Pause"}
                </DropdownMenuItem>
              ) : null}
              {sequence.status === "draft" ? (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => onDelete(sequence)}
                >
                  Delete
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];
}
