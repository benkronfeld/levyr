"use client";

import { ImportUrlDialog } from "@/components/import/import-url-dialog";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import type { LeadImportResult } from "@/lib/import/types";

const GENERIC_ERROR = "Something went wrong. Try again.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** Reads the import payload, or null when it is not the agreed shape. */
function readResult(value: unknown): LeadImportResult | null {
  if (!isRecord(value)) return null;
  if (typeof value.linkedin_url !== "string") return null;

  const emailStatus =
    value.email_status === "valid" || value.email_status === "accept_all"
      ? value.email_status
      : null;
  const sources = Array.isArray(value.sources)
    ? value.sources.filter((source): source is string => typeof source === "string")
    : [];
  const notices = Array.isArray(value.notices)
    ? value.notices.filter(
        (notice): notice is LeadImportResult["notices"][number] =>
          notice === "email_not_found" ||
          notice === "email_lookup_failed" ||
          notice === "email_lookup_skipped",
      )
    : [];

  return {
    full_name: textOrNull(value.full_name),
    linkedin_url: value.linkedin_url,
    company: textOrNull(value.company),
    job_title: textOrNull(value.job_title),
    location: textOrNull(value.location),
    email: textOrNull(value.email),
    email_status: emailStatus,
    sources,
    notices,
  };
}

interface ImportLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (result: LeadImportResult) => void;
}

/** The Import lead dialog. Nothing is saved here. */
export function ImportLeadDialog({
  open,
  onOpenChange,
  onImported,
}: ImportLeadDialogProps) {
  async function run(url: string, signal: AbortSignal): Promise<string | null> {
    const response = await fetch("/api/leads/import", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ linkedin_url: url }),
      signal,
    });

    if (!response.ok) return friendlyApiErrorResponse(response);

    const result = readResult(await response.json());
    if (result === null) return GENERIC_ERROR;

    onImported(result);
    return null;
  }

  return (
    <ImportUrlDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Import lead"
      label="LinkedIn profile URL"
      placeholder="linkedin.com/in/name"
      onSubmit={run}
    />
  );
}
