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
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import { leadAutoCreateSchema } from "@/lib/leads/auto-create";

interface AddLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list the new lead is added to. */
  listId: string;
  /** Refreshes the table after the lead was created. */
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
 * Adds a lead from a name plus one identifier. The server fills the remaining
 * person fields (email, company, title, location, LinkedIn) from the LinkedIn
 * profile and/or a grounded Tavily search before creating the record.
 */
export function AddLeadDialog({
  open,
  onOpenChange,
  listId,
  onAdded,
}: AddLeadDialogProps) {
  const nameId = useId();
  const identifierId = useId();
  const nameErrorId = useId();
  const identifierErrorId = useId();

  const [fullName, setFullName] = useState("");
  const [identifier, setIdentifier] = useState("");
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
    setFullName("");
    setIdentifier("");
    setFieldErrors({});
    setFormError(null);
    setPending(false);
  }

  function handleOpenChange(next: boolean) {
    // The enrichment request cannot be cancelled on the server, so closing
    // mid-flight would only hide a lead that is about to be created.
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

    const parsed = leadAutoCreateSchema.safeParse({
      full_name: fullName,
      identifier,
      list_ids: [listId],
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
      const response = await fetch("/api/leads", {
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
          if (errors.list_ids !== undefined) setFormError(errors.list_ids);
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
      <DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Add lead</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor={nameId}>Full name</Label>
            <Input
              id={nameId}
              value={fullName}
              onChange={(event) => {
                setFullName(event.target.value);
                clearFieldError("full_name");
              }}
              maxLength={200}
              autoFocus
              autoComplete="off"
              disabled={pending}
              aria-invalid={fieldErrors.full_name !== undefined}
              aria-describedby={
                fieldErrors.full_name !== undefined ? nameErrorId : undefined
              }
            />
            {fieldErrors.full_name !== undefined ? (
              <p id={nameErrorId} className="text-xs text-destructive">
                {fieldErrors.full_name}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={identifierId}>Company domain or LinkedIn URL</Label>
            <Input
              id={identifierId}
              value={identifier}
              onChange={(event) => {
                setIdentifier(event.target.value);
                clearFieldError("identifier");
              }}
              maxLength={500}
              inputMode="url"
              spellCheck={false}
              placeholder="acme.com or linkedin.com/in/name"
              disabled={pending}
              aria-invalid={fieldErrors.identifier !== undefined}
              aria-describedby={
                fieldErrors.identifier !== undefined
                  ? identifierErrorId
                  : undefined
              }
            />
            {fieldErrors.identifier !== undefined ? (
              <p id={identifierErrorId} className="text-xs text-destructive">
                {fieldErrors.identifier}
              </p>
            ) : null}
          </div>

          {pending ? (
            <p
              role="status"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Loader2Icon aria-hidden="true" className="size-4 animate-spin" />
              Looking up email and details…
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
                fullName.trim() === "" ||
                identifier.trim() === ""
              }
            >
              {pending ? "Adding…" : "Add lead"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
