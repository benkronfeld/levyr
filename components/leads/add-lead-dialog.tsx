"use client";

import { LoadingWord } from "@/components/common/loading-word";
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
import { leadAutoCreateSchema } from "@/lib/leads/auto-create";

interface AddLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list the new lead is added to. */
  listId: string;
  /** Refreshes the table after the lead was created. */
  onAdded: () => void;
  /** Saved blank: refresh the list, leaving the dialog open to say so. */
  onNothingFound: () => void;
}

const GENERIC_ERROR = "Something went wrong. Try again.";
const NOTHING_FOUND =
  "The contact was added, but nothing was found about them. Check the spelling of the name and the domain.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Whether the saved contact came back with no email, company or job title. */
function foundNothing(payload: unknown): boolean {
  if (!isRecord(payload) || !isRecord(payload.lead)) return false;
  const { email, company, job_title } = payload.lead;
  return !email && !company && !job_title;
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
  onNothingFound,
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
  const [added, setAdded] = useState(false);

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
    setAdded(false);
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
    if (pending || added || listId === "") return;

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

      const created: unknown = await response.json().catch(() => null);
      if (requestAbort.current !== controller) return;
      if (foundNothing(created)) {
        setAdded(true);
        setPending(false);
        onNothingFound();
        setFormError(NOTHING_FOUND);
        return;
      }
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
          <DialogTitle>Find contact</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <div className="space-y-2.5">
            <Label htmlFor={nameId}>Full name</Label>
            <Input
              className="h-11"
              id={nameId}
              value={fullName}
              onChange={(event) => {
                setFullName(sanitizeInput("text", event.target.value));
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

          <div className="space-y-2.5">
            <Label htmlFor={identifierId}>Company domain or LinkedIn URL</Label>
            <Input
              className="h-11"
              id={identifierId}
              value={identifier}
              onChange={(event) => {
                setIdentifier(sanitizeInput("identifier", event.target.value));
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
              <LoadingWord />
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
              {added ? "Close" : "Cancel"}
            </Button>
            <Button
              type="submit"
              variant="brand"
              disabled={
                pending ||
                added ||
                listId === "" ||
                fullName.trim() === "" ||
                identifier.trim() === ""
              }
            >
              {pending ? <LoadingWord /> : "Find contact"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
