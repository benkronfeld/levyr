import type { ColumnDef } from "@tanstack/react-table";

import { LeadRowActions } from "@/components/leads/lead-row-actions";
import { Badge } from "@/components/ui/badge";
import type { LeadRow, SendingStatus } from "@/lib/leads/types";

const STATUS_LABELS: Record<SendingStatus, string> = {
  not_enrolled: "Not enrolled",
  active: "Active",
  replied: "Replied",
  bounced: "Bounced",
  completed: "Completed",
  stopped: "Stopped",
};

function SendingStatusBadge({ status }: { status: SendingStatus }) {
  // Only the live signals carry the brand color; the rest stay neutral.
  const highlighted = status === "active" || status === "replied";

  return (
    <Badge variant={highlighted ? "default" : "outline"}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

export function leadColumns(
  onEdit: (lead: LeadRow) => void,
): ColumnDef<LeadRow>[] {
  return [
    {
      accessorKey: "full_name",
      header: "Full name",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="font-medium text-black">{row.original.full_name}</span>
      ),
    },
    {
      accessorKey: "email",
      header: "Email",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="text-gray-700">{row.original.email}</span>
      ),
    },
    {
      accessorKey: "linkedin_url",
      header: "LinkedIn",
      enableSorting: false,
      cell: ({ row }) => {
        const url = row.original.linkedin_url;
        if (url === null) {
          return <span className="text-gray-500">—</span>;
        }

        return (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#229DC8] underline-offset-4 hover:underline"
          >
            LinkedIn
          </a>
        );
      },
    },
    {
      accessorKey: "company",
      header: "Company",
      enableSorting: false,
      cell: ({ row }) =>
        row.original.company ?? <span className="text-gray-500">—</span>,
    },
    {
      accessorKey: "job_title",
      header: "Job title",
      enableSorting: false,
      cell: ({ row }) =>
        row.original.job_title ?? <span className="text-gray-500">—</span>,
    },
    {
      accessorKey: "sending_status",
      header: "Sending status",
      enableSorting: false,
      cell: ({ row }) => (
        <SendingStatusBadge status={row.original.sending_status} />
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <LeadRowActions
            lead={row.original}
            onEdit={() => onEdit(row.original)}
          />
        </div>
      ),
    },
  ];
}
