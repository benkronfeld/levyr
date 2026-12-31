"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";

import { SequencePerformanceSummary } from "@/components/sequences/sequence-performance";
import { SequenceProgressionBar } from "@/components/sequences/sequence-progression";
import { SequenceListStatusBadge } from "@/components/sequences/sequence-status-badge";
import type { SequenceListRow } from "@/lib/sequences/types";
import { formatTemplateDate } from "@/lib/templates/format";

export function sequenceColumns(): ColumnDef<SequenceListRow, unknown>[] {
  return [
    {
      id: "name",
      accessorKey: "name",
      header: "Name",
      enableSorting: false,
      cell: ({ row }) => (
        <Link
          href={`/sequences/${row.original.id}`}
          prefetch={true}
          className="block font-medium text-foreground hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      id: "status",
      accessorKey: "status",
      header: "Status",
      enableSorting: false,
      cell: ({ row }) => (
        <SequenceListStatusBadge sequence={row.original} />
      ),
    },
    {
      id: "progression",
      header: "Progression",
      enableSorting: false,
      cell: ({ row }) => (
        <SequenceProgressionBar progression={row.original.progression} />
      ),
    },
    {
      id: "created_at",
      accessorKey: "created_at",
      header: "Created",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground">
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
  ];
}
