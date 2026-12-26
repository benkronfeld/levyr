"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";

import { QueueStatusBadge } from "@/components/sequences/queue-status-badge";
import { stepLabel } from "@/components/sequences/wizard/wizard-utils";
import { formatMessageDate } from "@/lib/format/relative-time";
import type { QueueRow } from "@/lib/sequences/queue-types";

/** `timeZone` is the Settings zone that due times are shown in. */
export function queueColumns(
  timeZone: string,
): ColumnDef<QueueRow, unknown>[] {
  return [
    {
      id: "recipient",
      header: "Recipient",
      enableSorting: false,
      cell: ({ row }) => {
        const { leadName, email } = row.original;

        return (
          <div>
            <div className="font-medium text-foreground">
              {leadName ?? email ?? "—"}
            </div>
            {leadName !== null && email !== null ? (
              <div className="text-xs text-muted-foreground">{email}</div>
            ) : null}
          </div>
        );
      },
    },
    {
      id: "sequence",
      header: "Signal",
      enableSorting: false,
      cell: ({ row }) => (
        <Link
          href={`/sequences/${row.original.sequenceId}`}
          className="text-foreground hover:underline"
        >
          {row.original.sequenceName}
        </Link>
      ),
    },
    {
      id: "step",
      header: "Step",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          {stepLabel(row.original.stepPosition)}
        </span>
      ),
    },
    {
      id: "mailbox",
      header: "Mailbox",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.mailboxAddress ?? "—"}
        </span>
      ),
    },
    {
      id: "due",
      header: "Due",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground">
          {formatMessageDate(row.original.dueAt, timeZone)}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      enableSorting: false,
      cell: ({ row }) => (
        // Table cells do not wrap by default; the reason is a full sentence.
        <div className="flex min-w-56 flex-col gap-1 whitespace-normal">
          <QueueStatusBadge state={row.original.state} />
          <span className="text-xs text-muted-foreground">
            {row.original.reason}
          </span>
        </div>
      ),
    },
  ];
}
