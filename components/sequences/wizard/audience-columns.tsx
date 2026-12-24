"use client";

import type { ColumnDef } from "@tanstack/react-table";

import { ContactAvatar } from "@/components/common/contact-avatar";
import type { AudienceEntry } from "@/lib/sequences/types";
import { cn } from "@/lib/utils";

import { readReasonLabel } from "./wizard-utils";

/** The one-line eligibility label shown in the Audience column. */
function audienceLabel(entry: AudienceEntry): string {
  if (entry.bucket === "included") return "Included";
  return readReasonLabel(entry);
}

const AUDIENCE_STYLE: Record<AudienceEntry["bucket"], string> = {
  included: "text-muted-foreground",
  warned: "text-amber-300",
  blocked: "text-muted-foreground",
  suppressed: "text-muted-foreground",
};

/** Read-only People-style columns for choosing the sequence audience. */
export function audienceColumns(): ColumnDef<AudienceEntry>[] {
  return [
    {
      id: "full_name",
      header: "Full Name",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="flex max-w-[12rem] items-center gap-2">
          <ContactAvatar
            name={row.original.lead.full_name}
            seed={row.original.lead.id}
            kind="person"
          />
          <span
            className="min-w-0 truncate font-medium text-foreground"
            title={row.original.lead.full_name}
          >
            {row.original.lead.full_name}
          </span>
        </span>
      ),
    },
    {
      id: "email",
      header: "Email",
      enableSorting: false,
      cell: ({ row }) => (
        <span
          className="block max-w-[13rem] truncate text-foreground/90"
          title={row.original.lead.email ?? undefined}
        >
          {row.original.lead.email ?? "—"}
        </span>
      ),
    },
    {
      id: "company",
      header: "Company",
      enableSorting: false,
      cell: ({ row }) => (
        <span
          className="block max-w-[9rem] truncate text-foreground/90"
          title={row.original.lead.company ?? undefined}
        >
          {row.original.lead.company ?? "—"}
        </span>
      ),
    },
    {
      id: "job_title",
      header: "Job Title",
      enableSorting: false,
      cell: ({ row }) => (
        <span
          className="block max-w-[9rem] truncate text-foreground/90"
          title={row.original.lead.job_title ?? undefined}
        >
          {row.original.lead.job_title ?? "—"}
        </span>
      ),
    },
    {
      id: "audience",
      header: "Audience",
      enableSorting: false,
      cell: ({ row }) => (
        <span
          className={cn(
            "whitespace-nowrap text-sm",
            AUDIENCE_STYLE[row.original.bucket],
          )}
        >
          {audienceLabel(row.original)}
        </span>
      ),
    },
  ];
}
