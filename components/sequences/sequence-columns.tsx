"use client";

import { useState } from "react";
import Link from "next/link";
import type { ColumnDef, RowData } from "@tanstack/react-table";
import { PencilIcon, Trash2Icon } from "lucide-react";

import { InlineRename } from "@/components/lists/inline-rename";
import {
  SequencePerformanceSummary,
  type PerformanceWidths,
} from "@/components/sequences/sequence-performance";
import { SequenceProgressionBar } from "@/components/sequences/sequence-progression";
import { SequenceListStatusBadge } from "@/components/sequences/sequence-status-badge";
import { Button } from "@/components/ui/button";
import { SEQUENCE_NAME_MAX } from "@/lib/sequences/schema";
import type { SequenceListRow } from "@/lib/sequences/types";
import { formatTemplateDate } from "@/lib/templates/format";
import { cn } from "@/lib/utils";

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- must match the library's declaration
  interface TableMeta<TData extends RowData> {
    performanceWidths?: PerformanceWidths;
    sequenceActions?: {
      deletePending: boolean;
      renamingId: string | null;
      onRename: (row: SequenceListRow) => void;
      onRenameSave: (row: SequenceListRow, typed: string) => void;
      onRenameCancel: () => void;
      onDelete: (row: SequenceListRow) => void;
    };
  }
}

/** A row's rename and delete icons. Delete takes a second click to confirm. */
function RowActions({
  row,
  deletePending,
  onRename,
  onDelete,
}: {
  row: SequenceListRow;
  deletePending: boolean;
  onRename: (row: SequenceListRow) => void;
  onDelete: (row: SequenceListRow) => void;
}) {
  const [armed, setArmed] = useState(false);
  const button = "size-[18px] text-muted-foreground hover:text-foreground";

  return (
    // The icons sit at the two ends of the "Actions" title above them. Each
    // margin takes back the button's 3px around its icon and the blank inside
    // the drawing (half a pixel for the pencil, one for the bin).
    <div className="mr-[-4px] ml-[-3.5px] flex items-center justify-between">
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={`Rename signal ${row.name}`}
        title="Rename"
        onClick={() => onRename(row)}
        className={button}
      >
        <PencilIcon aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={`${armed ? "Confirm delete" : "Delete"} signal ${row.name}`}
        title={armed ? "Click again to delete" : "Delete"}
        disabled={deletePending}
        onClick={() => {
          if (armed) onDelete(row);
          setArmed(!armed);
        }}
        onBlur={() => setArmed(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setArmed(false);
        }}
        className={cn(
          button,
          armed && "text-destructive hover:text-destructive",
        )}
      >
        <Trash2Icon
          aria-hidden="true"
          className={cn(
            armed &&
              "animate-[trash-shake_0.4s_ease-in-out] motion-reduce:animate-none",
          )}
        />
      </Button>
    </div>
  );
}

export function sequenceColumns(): ColumnDef<SequenceListRow, unknown>[] {
  return [
    {
      id: "name",
      accessorKey: "name",
      header: "Name",
      enableSorting: false,
      cell: ({ row, table }) => {
        const actions = table.options.meta?.sequenceActions;
        return actions?.renamingId === row.original.id ? (
          <div className="flex font-medium">
            <InlineRename
              label={`Name of signal ${row.original.name}`}
              name={row.original.name}
              maxLength={SEQUENCE_NAME_MAX}
              onDraft={() => {}}
              onSave={(typed) => actions.onRenameSave(row.original, typed)}
              onCancel={actions.onRenameCancel}
            />
          </div>
        ) : (
          <Link
            href={`/sequences/${row.original.id}`}
            prefetch={true}
            className="block font-medium text-foreground hover:underline"
          >
            {row.original.name}
          </Link>
        );
      },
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
      cell: ({ row, table }) => (
        <SequencePerformanceSummary
          metrics={row.original.metrics}
          widths={table.options.meta?.performanceWidths}
        />
      ),
    },
    {
      id: "actions",
      header: "Actions",
      enableSorting: false,
      cell: ({ row, table }) => {
        const actions = table.options.meta?.sequenceActions;
        return actions === undefined ? null : (
          <RowActions row={row.original} {...actions} />
        );
      },
    },
  ];
}
