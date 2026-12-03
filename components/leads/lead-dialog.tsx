"use client";

import { useId, useState, type FormEvent } from "react";
import type { ZodError } from "zod";

import { ListOption } from "@/components/lists/list-option";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LeadImportResult } from "@/lib/import/types";
import { leadCreateSchema, leadUpdateSchema } from "@/lib/leads/schema";
import type { LeadRow } from "@/lib/leads/types";
import { listGroups } from "@/lib/lists/tree";
import type { ListTree } from "@/lib/lists/types";

const DUPLICATE_EMAIL =
  "A lead with this email already exists.";
const GENERIC_ERROR = "Something went wrong. Try again.";

interface LeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  lead?: LeadRow | null;
  /** Prefill from a LinkedIn import. Ignored in edit mode. */
  initial?: LeadImportResult | null;
  tree: ListTree;
  currentListId: string | null;
  onSaved: (lead: LeadRow) => void;
}

interface ParsedApiError {
  code: string | null;
  message: string | null;
  fieldErrors: Record<string, string> | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toFieldErrors(error: ZodError): Record<string, string> {
  const flattened = error.flatten();
  const result: Record<string, string> = {};

  for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) {
      result[key] = messages[0];
    }
  }

  return result;
}

function parseApiError(value: unknown): ParsedApiError {
  if (!isRecord(value)) {
    return { code: null, message: null, fieldErrors: null };
  }

  const code = typeof value.error === "string" ? value.error : null;
  const message = typeof value.message === "string" ? value.message : null;

  let fieldErrors: Record<string, string> | null = null;
  if (isRecord(value.field_errors)) {
    fieldErrors = {};
    for (const [key, entry] of Object.entries(value.field_errors)) {
      if (typeof entry === "string") fieldErrors[key] = entry;
    }
  }

  return { code, message, fieldErrors };
}

function readSavedLead(value: unknown): LeadRow | null {
  if (!isRecord(value) || !isRecord(value.lead)) return null;
  if (typeof value.lead.id !== "string") return null;
  if (typeof value.lead.full_name !== "string") return null;
  return value.lead as unknown as LeadRow;
}

export function LeadDialog({
  open,
  onOpenChange,
  mode,
  lead = null,
  initial = null,
  tree,
  currentListId,
  onSaved,
}: LeadDialogProps) {
  const fullNameId = useId();
  const emailId = useId();
  const linkedinId = useId();
  const companyId = useId();
  const jobTitleId = useId();
  const locationId = useId();
  const fullNameErrorId = useId();
  const emailErrorId = useId();
  const linkedinErrorId = useId();
  const companyErrorId = useId();
  const jobTitleErrorId = useId();
  const locationErrorId = useId();
  const listErrorId = useId();

  // The dialog is remounted (keyed) whenever the prefill changes, so these
  // initializers run once per opened form.
  const prefill = mode === "create" ? initial : null;
  const [fullName, setFullName] = useState(
    prefill?.full_name ?? lead?.full_name ?? "",
  );
  const [email, setEmail] = useState(prefill?.email ?? lead?.email ?? "");
  const [linkedinUrl, setLinkedinUrl] = useState(
    prefill?.linkedin_url ?? lead?.linkedin_url ?? "",
  );
  const [company, setCompany] = useState(
    prefill?.company ?? lead?.company ?? "",
  );
  const [jobTitle, setJobTitle] = useState(
    prefill?.job_title ?? lead?.job_title ?? "",
  );
  const [location, setLocation] = useState(
    prefill?.location ?? lead?.location ?? "",
  );
  const [listIds, setListIds] = useState<string[]>(() => {
    if (lead !== null) return [...lead.list_ids];
    return currentListId === null ? [] : [currentListId];
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const groups = listGroups(tree);

  const showEmailStatus =
    mode === "create" &&
    initial?.email_status != null &&
    email.trim() !== "";

  const emailNote =
    mode === "create" && initial !== null && email.trim() === ""
      ? initial.notices.includes("email_lookup_failed")
        ? "Email lookup failed."
        : initial.notices.includes("email_not_found")
          ? "No verified email found."
          : null
      : null;

  function clearFieldError(field: string) {
    setFieldErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function toggleList(listId: string) {
    setListIds((current) => {
      if (current.includes(listId)) {
        return current.filter((id) => id !== listId);
      }
      return [...current, listId];
    });
    clearFieldError("list_ids");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const payload = {
      full_name: fullName,
      email,
      linkedin_url: linkedinUrl,
      company,
      job_title: jobTitle,
      location,
      list_ids: listIds,
    };

    const parsed =
      mode === "create"
        ? leadCreateSchema.safeParse(payload)
        : leadUpdateSchema.safeParse(payload);

    if (!parsed.success) {
      setFieldErrors(toFieldErrors(parsed.error));
      return;
    }

    if (mode === "edit" && lead === null) return;

    setFieldErrors({});
    setPending(true);

    try {
      const response = await fetch(
        mode === "create" ? "/api/leads" : `/api/leads/${lead?.id ?? ""}`,
        {
          method: mode === "create" ? "POST" : "PATCH",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(parsed.data),
        },
      );

      if (!response.ok) {
        let payloadValue: unknown = null;
        try {
          payloadValue = await response.json();
        } catch {
          payloadValue = null;
        }

        const apiError = parseApiError(payloadValue);
        if (apiError.fieldErrors !== null) {
          setFieldErrors(apiError.fieldErrors);
        }
        if (apiError.code === "duplicate_email") {
          setFormError(DUPLICATE_EMAIL);
        } else if (apiError.message !== null) {
          setFormError(apiError.message);
        } else if (apiError.fieldErrors === null) {
          setFormError(GENERIC_ERROR);
        }
        return;
      }

      const saved = readSavedLead(await response.json());
      if (saved === null) {
        setFormError("The lead was saved but could not be read. Refresh the page.");
        return;
      }

      onSaved(saved);
    } catch {
      setFormError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Add lead" : "Edit lead"}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor={fullNameId}>Full name</Label>
            <Input
              id={fullNameId}
              value={fullName}
              onChange={(event) => {
                setFullName(event.target.value);
                clearFieldError("full_name");
              }}
              maxLength={200}
              autoFocus
              aria-invalid={fieldErrors.full_name !== undefined}
              aria-describedby={
                fieldErrors.full_name !== undefined ? fullNameErrorId : undefined
              }
            />
            {fieldErrors.full_name !== undefined ? (
              <p id={fullNameErrorId} className="text-xs text-destructive">
                {fieldErrors.full_name}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Label htmlFor={emailId}>Email (optional)</Label>
              {showEmailStatus ? (
                <Badge
                  variant="outline"
                  className="bg-gray-200 text-black"
                >
                  {initial?.email_status === "accept_all"
                    ? "Accept-all"
                    : "Valid"}
                </Badge>
              ) : null}
            </div>
            <Input
              id={emailId}
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                clearFieldError("email");
              }}
              maxLength={320}
              aria-invalid={fieldErrors.email !== undefined}
              aria-describedby={
                fieldErrors.email !== undefined ? emailErrorId : undefined
              }
            />
            {fieldErrors.email !== undefined ? (
              <p id={emailErrorId} className="text-xs text-destructive">
                {fieldErrors.email}
              </p>
            ) : null}
            {emailNote !== null ? (
              <p className="text-xs text-gray-600">{emailNote}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={linkedinId}>LinkedIn</Label>
            <Input
              id={linkedinId}
              type="url"
              value={linkedinUrl}
              onChange={(event) => {
                setLinkedinUrl(event.target.value);
                clearFieldError("linkedin_url");
              }}
              maxLength={500}
              placeholder="linkedin.com/in/name"
              aria-invalid={fieldErrors.linkedin_url !== undefined}
              aria-describedby={
                fieldErrors.linkedin_url !== undefined
                  ? linkedinErrorId
                  : undefined
              }
            />
            {fieldErrors.linkedin_url !== undefined ? (
              <p id={linkedinErrorId} className="text-xs text-destructive">
                {fieldErrors.linkedin_url}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={companyId}>Company</Label>
              <Input
                id={companyId}
                value={company}
                onChange={(event) => {
                  setCompany(event.target.value);
                  clearFieldError("company");
                }}
                maxLength={200}
                aria-invalid={fieldErrors.company !== undefined}
                aria-describedby={
                  fieldErrors.company !== undefined ? companyErrorId : undefined
                }
              />
              {fieldErrors.company !== undefined ? (
                <p id={companyErrorId} className="text-xs text-destructive">
                  {fieldErrors.company}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={jobTitleId}>Job title</Label>
              <Input
                id={jobTitleId}
                value={jobTitle}
                onChange={(event) => {
                  setJobTitle(event.target.value);
                  clearFieldError("job_title");
                }}
                maxLength={200}
                aria-invalid={fieldErrors.job_title !== undefined}
                aria-describedby={
                  fieldErrors.job_title !== undefined
                    ? jobTitleErrorId
                    : undefined
                }
              />
              {fieldErrors.job_title !== undefined ? (
                <p id={jobTitleErrorId} className="text-xs text-destructive">
                  {fieldErrors.job_title}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={locationId}>Location</Label>
            <Input
              id={locationId}
              value={location}
              onChange={(event) => {
                setLocation(event.target.value);
                clearFieldError("location");
              }}
              maxLength={200}
              placeholder="City, State"
              aria-invalid={fieldErrors.location !== undefined}
              aria-describedby={
                fieldErrors.location !== undefined
                  ? locationErrorId
                  : undefined
              }
            />
            {fieldErrors.location !== undefined ? (
              <p id={locationErrorId} className="text-xs text-destructive">
                {fieldErrors.location}
              </p>
            ) : null}
          </div>

          <fieldset
            className="space-y-2"
            aria-describedby={
              fieldErrors.list_ids !== undefined ? listErrorId : undefined
            }
          >
            <legend className="text-sm font-medium text-black">Lists</legend>
            <div className="max-h-52 space-y-3 overflow-y-auto rounded-md border border-gray-200 p-3">
              {groups.length === 0 ? (
                <p className="text-sm text-gray-600">Create a list first.</p>
              ) : (
                groups.map((group) => (
                  <div key={group.key} className="space-y-1.5">
                    <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                      {group.label}
                    </p>
                    <ul className="space-y-1">
                      {group.lists.map((list) => (
                        <li key={list.id}>
                          <ListOption
                            name={list.name}
                            selected={listIds.includes(list.id)}
                            onToggle={() => toggleList(list.id)}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
            {fieldErrors.list_ids !== undefined ? (
              <p id={listErrorId} role="alert" className="text-xs text-destructive">
                {fieldErrors.list_ids}
              </p>
            ) : null}
          </fieldset>

          {formError !== null ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={mode === "create" ? "brand" : "default"}
              disabled={pending}
            >
              {pending
                ? "Saving..."
                : mode === "create"
                  ? "Add lead"
                  : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
