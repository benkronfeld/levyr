"use client";

import type { ColumnDef } from "@tanstack/react-table";

import type { AudienceEntry } from "@/lib/sequences/types";
import { cn } from "@/lib/utils";

import { readReasonLabel } from "./wizard-utils";

/** The one-line eligibility label shown in the Audience column. */
function audienceLabel(entry: AudienceEntry): string {
  if (entry.bucket === "included") return "Included";
  return readReasonLabel(entry);
}

function text(
  id: string,
  header: string,
  read: (entry: AudienceEntry) => string | null | undefined,
  className = "text-muted-foreground",
): ColumnDef<AudienceEntry> {
  return {
    id,
    header,
    enableSorting: false,
    cell: ({ row }) => (
      <span className={cn("block max-w-60 truncate", className)}>
        {read(row.original) || "—"}
      </span>
    ),
  };
}

/** The Network page's Contacts columns as plain text, plus who can be emailed. */
export function audienceColumns(): ColumnDef<AudienceEntry>[] {
  return [
    text("full_name", "Full Name", ({ lead }) => lead.full_name, "text-foreground"),
    text("email", "Email", ({ lead }) => lead.email),
    text("phone", "Phone Number", ({ lead }) => lead.phone),
    text("company", "Company", ({ lead }) => lead.company),
    text("job_title", "Job Title", ({ lead }) => lead.job_title),
    text("location", "Location", ({ lead }) => lead.location),
    {
      id: "linkedin_url",
      header: "LinkedIn",
      enableSorting: false,
      cell: ({ row }) =>
        row.original.lead.linkedin_url ? (
          <a
            href={row.original.lead.linkedin_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-foreground underline-offset-4 hover:underline"
          >
            LinkedIn
          </a>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    text("audience", "Audience", audienceLabel),
  ];
}
