"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Loader2Icon } from "lucide-react";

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
import { sanitizeInput } from "@/lib/leads/format-input";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import { companyAutoCreateSchema } from "@/lib/companies/schema";

interface AddCompanyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list the new company is added to. */
  listId: string;
  /** Refreshes the table after the company was created. */
  onAdded: () => void;
}

const GENERIC_ERROR = "Something went wrong. Try again.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readFieldErrors(payload: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!isRecord(payload) || !isRecord(payload.field_errors)) return result;

  for (const [key, value] of Object.entries(payload.field_errors)) {
    if (typeof value === "string") result[key] = value;
  }
  return result;
}

/**
 * Adds a company from its name and website. The server fills location and size
 * from a grounded Tavily search before creating the record.
 */
export function AddCompanyDialog({
  open,
  onOpenChange,
  listId,
  onAdded,
}: AddCompanyDialogProps) {
  const nameId = useId();
  const websiteId = useId();
  const nameErrorId = useId();
  const websiteErrorId = useId();

  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const requestAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => requestAbort.current?.abort();
  }, []);

  function reset() {
    requestAbort.current?.abort();
    requestAbort.current = null;
    setName("");
    setWebsite("");
    setFieldErrors({});
    setFormError(null);
    setPending(false);
  }

  function handleOpenChange(next: boolean) {
    // The enrichment request cannot be cancelled on the server, so closing
    // mid-flight would only hide a company that is about to be created.
    if (!next && pending) return;
    if (!next) reset();
    onOpenChange(next);
  }

  function clearFieldError(field: string) {
    setFieldErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || listId === "") return;

    const parsed = companyAutoCreateSchema.safeParse({
      name,
      website,
      list_id: listId,
    });

    if (!parsed.success) {
      const flattened = parsed.error.flatten().fieldErrors;
      const next: Record<string, string> = {};
      for (const [key, messages] of Object.entries(flattened)) {
        if (Array.isArray(messages) && messages[0] !== undefined) {
          next[key] = messages[0];
        }
      }
      setFieldErrors(next);
      return;
    }

    requestAbort.current?.abort();
    const controller = new AbortController();
    requestAbort.current = controller;
    setFieldErrors({});
    setFormError(null);
    setPending(true);

    try {
      const response = await fetch("/api/companies", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(parsed.data),
        signal: controller.signal,
      });

      if (requestAbort.current !== controller) return;

      if (!response.ok) {
        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }
        if (requestAbort.current !== controller) return;

        const errors = readFieldErrors(payload);
        if (Object.keys(errors).length > 0) {
          setFieldErrors(errors);
          if (errors.list_id !== undefined) setFormError(errors.list_id);
        } else {
          setFormError(friendlyApiErrorPayload(payload));
        }
        return;
      }

      if (requestAbort.current !== controller) return;
      onAdded();
      // The request is finished, so the close guard must not block the reset.
      setPending(false);
      handleOpenChange(false);
    } catch {
      if (!controller.signal.aborted) setFormError(GENERIC_ERROR);
    } finally {
      if (requestAbort.current === controller) setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="gap-6 p-8 sm:max-w-xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Find company</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <div className="space-y-2.5">
            <Label htmlFor={nameId}>Name</Label>
            <Input
              className="h-11"
              id={nameId}
              value={name}
              onChange={(event) => {
                setName(sanitizeInput("text", event.target.value));
                clearFieldError("name");
              }}
              maxLength={200}
              autoFocus
              autoComplete="off"
              disabled={pending}
              aria-invalid={fieldErrors.name !== undefined}
              aria-describedby={
                fieldErrors.name !== undefined ? nameErrorId : undefined
              }
            />
            {fieldErrors.name !== undefined ? (
              <p id={nameErrorId} className="text-xs text-destructive">
                {fieldErrors.name}
              </p>
            ) : null}
          </div>

          <div className="space-y-2.5">
            <Label htmlFor={websiteId}>Website</Label>
            <Input
              className="h-11"
              id={websiteId}
              inputMode="url"
              value={website}
              onChange={(event) => {
                setWebsite(sanitizeInput("website", event.target.value));
                clearFieldError("website");
              }}
              maxLength={500}
              placeholder="acme.com"
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
              aria-invalid={fieldErrors.website !== undefined}
              aria-describedby={
                fieldErrors.website !== undefined ? websiteErrorId : undefined
              }
            />
            {fieldErrors.website !== undefined ? (
              <p id={websiteErrorId} className="text-xs text-destructive">
                {fieldErrors.website}
              </p>
            ) : null}
          </div>

          {pending ? (
            <p
              role="status"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Loader2Icon aria-hidden="true" className="size-4 animate-spin" />
              Looking up company details…
            </p>
          ) : null}

          {formError !== null ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="brand"
              disabled={
                pending ||
                listId === "" ||
                name.trim() === "" ||
                website.trim() === ""
              }
            >
              {pending ? "Finding…" : "Find company"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
