"use client";

import type { ColumnDef } from "@tanstack/react-table";

import { ContactAvatar } from "@/components/common/contact-avatar";
import { EditableCell } from "@/components/common/editable-cell";
import { Badge } from "@/components/ui/badge";
import { leadUpdateSchema } from "@/lib/leads/schema";
import type { LeadRow, SendingStatus } from "@/lib/leads/types";
import { cn } from "@/lib/utils";

const STATUS_LABELS: Record<SendingStatus, string> = {
  not_enrolled: "Not enrolled",
  active: "Active",
  replied: "Replied",
  bounced: "Bounced",
  completed: "Completed",
  stopped: "Stopped",
};

/** Lead fields that can be edited inline (URLs, lists and status stay in the dialog). */
export type LeadInlineField = "full_name" | "email" | "company" | "job_title";

export type LeadFieldSave = (
  leadId: string,
  field: LeadInlineField,
  value: string,
) => Promise<string | null>;

export interface LeadColumnActions {
  onSaveField: LeadFieldSave;
  /** Single-click on the name opens the row's profile card. */
  onOpenLead?: (lead: LeadRow) => void;
}

function validateField(field: LeadInlineField, value: string): string | null {
  const parsed = leadUpdateSchema.safeParse({ [field]: value });
  if (parsed.success) return null;
  return parsed.error.issues[0]?.message ?? "Check this value.";
}

const SENDING_STATUS_CLASS: Record<SendingStatus, string> = {
  not_enrolled: "border-gray-300 bg-white text-gray-600",
  // Underway: Gatherer blue.
  active: "border-brand bg-brand/5 text-brand-hover",
  // A reply ends this lead's outreach, so it reads as finished: green.
  replied: "border-emerald-300 bg-emerald-50 text-emerald-800",
  bounced: "border-gray-300 bg-white text-gray-600",
  // Completed: green.
  completed: "border-emerald-300 bg-emerald-50 text-emerald-800",
  stopped: "border-gray-300 bg-white text-gray-600",
};

function SendingStatusBadge({ status }: { status: SendingStatus }) {
  return (
    <Badge
      variant="outline"
      className={cn("font-normal", SENDING_STATUS_CLASS[status])}
    >
      {STATUS_LABELS[status]}
    </Badge>
  );
}

export function leadColumns({
  onSaveField,
  onOpenLead,
}: LeadColumnActions): ColumnDef<LeadRow>[] {
  return [
    {
      accessorKey: "full_name",
      header: "Full name",
      enableSorting: false,
      cell: ({ row }) => (
        <EditableCell
          value={row.original.full_name}
          fieldLabel="full name"
          rowLabel={row.original.full_name}
          onSave={(value) => onSaveField(row.original.id, "full_name", value)}
          validate={(value) => validateField("full_name", value)}
          maxLength={200}
          displayClassName="font-medium text-black"
          onActivate={
            onOpenLead === undefined
              ? undefined
              : () => onOpenLead(row.original)
          }
          leading={
            <ContactAvatar
              name={row.original.full_name}
              seed={row.original.id}
              kind="person"
            />
          }
        />
      ),
    },
    {
      accessorKey: "email",
      header: "Email",
      enableSorting: false,
      cell: ({ row }) => (
        <EditableCell
          value={row.original.email ?? ""}
          fieldLabel="email"
          rowLabel={row.original.full_name}
          onSave={(value) => onSaveField(row.original.id, "email", value)}
          validate={(value) => validateField("email", value)}
          inputType="email"
          maxLength={320}
          displayClassName="text-gray-700"
        />
      ),
    },
    {
      accessorKey: "company",
      header: "Company",
      enableSorting: false,
      cell: ({ row }) => (
        <EditableCell
          value={row.original.company ?? ""}
          fieldLabel="company"
          rowLabel={row.original.full_name}
          onSave={(value) => onSaveField(row.original.id, "company", value)}
          validate={(value) => validateField("company", value)}
          maxLength={200}
          placeholder="Company"
        />
      ),
    },
    {
      accessorKey: "job_title",
      header: "Job title",
      enableSorting: false,
      cell: ({ row }) => (
        <EditableCell
          value={row.original.job_title ?? ""}
          fieldLabel="job title"
          rowLabel={row.original.full_name}
          onSave={(value) => onSaveField(row.original.id, "job_title", value)}
          validate={(value) => validateField("job_title", value)}
          maxLength={200}
          placeholder="Job title"
        />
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
            className="font-medium text-brand underline-offset-4 hover:underline"
          >
            LinkedIn
          </a>
        );
      },
    },
    {
      accessorKey: "sending_status",
      header: "Sending status",
      enableSorting: false,
      cell: ({ row }) => (
        <SendingStatusBadge status={row.original.sending_status} />
      ),
    },
  ];
}
