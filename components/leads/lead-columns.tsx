"use client";

import type { ColumnDef } from "@tanstack/react-table";

import { ContactAvatar } from "@/components/common/contact-avatar";
import { EditableCell } from "@/components/common/editable-cell";
import { PriorityCell } from "@/components/leads/priority-cell";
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

/** Lead fields that can be edited inline (lists and status stay in the dialog). */
export type LeadInlineField =
  | "full_name"
  | "email"
  | "linkedin_url"
  | "company"
  | "job_title"
  | "location"
  | "priority";

export type LeadFieldSave = (
  leadId: string,
  field: LeadInlineField,
  /** null clears a nullable field (the priority toggle). */
  value: string | null,
) => Promise<string | null>;

export interface LeadColumnActions {
  onSaveField: LeadFieldSave;
  /** Single-click on the name opens the row's profile card. */
  onOpenLead?: (lead: LeadRow) => void;
  /** Autofill values keyed `${rowId}:${field}`, shown over the server row. */
  autofillValues?: ReadonlyMap<string, string>;
  /** Autofill notices keyed `${rowId}:${field}` (for example "Not found"). */
  autofillNotices?: ReadonlyMap<string, string>;
}

function validateField(field: LeadInlineField, value: string): string | null {
  const parsed = leadUpdateSchema.safeParse({ [field]: value });
  if (parsed.success) return null;
  return parsed.error.issues[0]?.message ?? "Check this value.";
}

const SENDING_STATUS_CLASS: Record<SendingStatus, string> = {
  not_enrolled: "bg-muted text-foreground",
  // Underway: the white brand accent.
  active: "bg-brand text-black",
  // A reply ends this lead's outreach, so it reads as finished: green.
  replied: "bg-emerald-200 text-black",
  bounced: "bg-muted text-foreground",
  // Completed: green.
  completed: "bg-emerald-200 text-black",
  stopped: "bg-muted text-foreground",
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
  autofillValues,
  autofillNotices,
}: LeadColumnActions): ColumnDef<LeadRow>[] {
  return [
    {
      accessorKey: "full_name",
      header: "Full Name",
      enableSorting: false,
      cell: ({ row }) => (
        <EditableCell
          value={row.original.full_name}
          fieldLabel="full name"
          rowLabel={row.original.full_name}
          onSave={(value) => onSaveField(row.original.id, "full_name", value)}
          validate={(value) => validateField("full_name", value)}
          maxLength={200}
          displayClassName="font-medium text-foreground"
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
      cell: ({ row }) => {
        const transient = autofillValues?.get(`${row.original.id}:email`);
        const notice =
          autofillNotices?.get(`${row.original.id}:email`) ?? null;

        return (
          <EditableCell
            value={row.original.email ?? transient ?? ""}
            fieldLabel="email"
            rowLabel={row.original.full_name}
            onSave={(value) => onSaveField(row.original.id, "email", value)}
            validate={(value) => validateField("email", value)}
            inputType="email"
            maxLength={320}
            displayClassName="text-foreground/90"
            notice={notice}
          />
        );
      },
    },
    {
      accessorKey: "company",
      header: "Company",
      enableSorting: false,
      cell: ({ row }) => {
        const transient = autofillValues?.get(`${row.original.id}:company`);
        const notice =
          autofillNotices?.get(`${row.original.id}:company`) ?? null;

        return (
          <EditableCell
            value={row.original.company ?? transient ?? ""}
            fieldLabel="company"
            rowLabel={row.original.full_name}
            onSave={(value) => onSaveField(row.original.id, "company", value)}
            validate={(value) => validateField("company", value)}
            maxLength={200}
            placeholder="Company"
            notice={notice}
          />
        );
      },
    },
    {
      accessorKey: "job_title",
      header: "Job Title",
      enableSorting: false,
      cell: ({ row }) => {
        const transient = autofillValues?.get(`${row.original.id}:job_title`);
        const notice =
          autofillNotices?.get(`${row.original.id}:job_title`) ?? null;

        return (
          <EditableCell
            value={row.original.job_title ?? transient ?? ""}
            fieldLabel="job title"
            rowLabel={row.original.full_name}
            onSave={(value) => onSaveField(row.original.id, "job_title", value)}
            validate={(value) => validateField("job_title", value)}
            maxLength={200}
            placeholder="Job title"
            notice={notice}
          />
        );
      },
    },
    {
      accessorKey: "location",
      header: "Location",
      enableSorting: false,
      cell: ({ row }) => {
        const transient = autofillValues?.get(`${row.original.id}:location`);
        const notice =
          autofillNotices?.get(`${row.original.id}:location`) ?? null;

        return (
          <EditableCell
            value={row.original.location ?? transient ?? ""}
            fieldLabel="location"
            rowLabel={row.original.full_name}
            onSave={(value) => onSaveField(row.original.id, "location", value)}
            validate={(value) => validateField("location", value)}
            maxLength={200}
            placeholder="City, State"
            notice={notice}
          />
        );
      },
    },
    {
      accessorKey: "linkedin_url",
      header: "LinkedIn",
      enableSorting: false,
      cell: ({ row }) => {
        const transient = autofillValues?.get(
          `${row.original.id}:linkedin_url`,
        );
        const notice =
          autofillNotices?.get(`${row.original.id}:linkedin_url`) ?? null;
        const url = row.original.linkedin_url ?? transient ?? null;

        // Empty: double-click to paste a profile URL. Filled: the anchor opens
        // the profile on click.
        if (url === null || url === "") {
          return (
            <EditableCell
              value=""
              fieldLabel="LinkedIn URL"
              rowLabel={row.original.full_name}
              onSave={(value) =>
                onSaveField(row.original.id, "linkedin_url", value)
              }
              validate={(value) => validateField("linkedin_url", value)}
              maxLength={500}
              placeholder="linkedin.com/in/name"
              notice={notice}
            />
          );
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
      accessorKey: "priority",
      header: "Priority",
      enableSorting: false,
      cell: ({ row }) => (
        <PriorityCell
          priority={row.original.priority}
          leadName={row.original.full_name}
          onSelect={(priority) =>
            onSaveField(row.original.id, "priority", priority)
          }
        />
      ),
    },
    {
      accessorKey: "sending_status",
      header: "Sending Status",
      enableSorting: false,
      cell: ({ row }) => (
        <SendingStatusBadge status={row.original.sending_status} />
      ),
    },
  ];
}
