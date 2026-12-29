"use client";

import {
  RocketProgress,
  useRocketFall,
} from "@/components/common/rocket-progress";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sanitizeInput } from "@/lib/leads/format-input";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import {
  CONTACT_STAGES,
  DONE_STAGE,
  FIND_LIMIT_MS,
  FIND_TIMED_OUT,
  type ProgressStage,
} from "@/lib/progress/stages";
import { PROGRESS_TYPE, readProgressResponse } from "@/lib/progress/stream";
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
/** Long enough to see the rocket arrive before the dialog closes. */
const ARRIVAL_MS = 600;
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
  const domainId = useId();
  const linkedinId = useId();
  const nameErrorId = useId();
  const domainErrorId = useId();
  const linkedinErrorId = useId();

  const [fullName, setFullName] = useState("");
  const [domain, setDomain] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [added, setAdded] = useState(false);
  const [stage, setStage] = useState<ProgressStage>(CONTACT_STAGES.search);
  const rocket = useRocketFall();

  const requestAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => requestAbort.current?.abort();
  }, []);

  function reset() {
    requestAbort.current?.abort();
    requestAbort.current = null;
    setFullName("");
    setDomain("");
    setLinkedin("");
    setFieldErrors({});
    setFormError(null);
    setPending(false);
    setAdded(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      // Before the bar goes, while the rocket still has a place to fall from.
      if (pending) rocket.drop();
      // Cancels a running search; it may have saved just before.
      if (pending) onNothingFound();
      reset();
    }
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
      domain,
      linkedin_url: linkedin,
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
    setStage(CONTACT_STAGES.search);
    setPending(true);
    let timedOut = false;
    const limit = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, FIND_LIMIT_MS);

    try {
      const request = await fetch("/api/leads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: PROGRESS_TYPE,
        },
        body: JSON.stringify(parsed.data),
        signal: controller.signal,
      });
      const response = await readProgressResponse(
        request,
        setStage,
        controller.signal,
      );
      clearTimeout(limit);

      if (requestAbort.current !== controller) return;

      if (!response.ok) {
        rocket.drop();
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
      setStage(DONE_STAGE);
      await new Promise((resolve) => setTimeout(resolve, ARRIVAL_MS));
      if (requestAbort.current !== controller) return;
      if (foundNothing(created)) {
        setAdded(true);
        setPending(false);
        onNothingFound();
        setFormError(NOTHING_FOUND);
        return;
      }
      onAdded();
      reset();
      onOpenChange(false);
    } catch {
      // Closed or cancelled by the user: nothing to report.
      if (controller.signal.aborted && !timedOut) return;
      rocket.drop();
      setFormError(timedOut ? FIND_TIMED_OUT : GENERIC_ERROR);
      // In case it was saved as time ran out.
      if (timedOut) onNothingFound();
    } finally {
      clearTimeout(limit);
      if (requestAbort.current === controller) setPending(false);
    }
  }

  return (
    <>
    {rocket.falling}
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="gap-6 p-8 sm:max-w-xl"
        aria-describedby={undefined}
        onInteractOutside={(event) => {
          // A stray click must not cancel a running search.
          if (pending) event.preventDefault();
        }}
      >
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
            <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2 sm:items-start">
              <div className="space-y-2.5">
                <Label htmlFor={domainId}>Company domain</Label>
                <Input
                  className="h-11"
                  id={domainId}
                  value={domain}
                  onChange={(event) => {
                    setDomain(sanitizeInput("identifier", event.target.value));
                    clearFieldError("domain");
                    clearFieldError("identifiers");
                  }}
                  maxLength={500}
                  inputMode="url"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="acme.com"
                  disabled={pending}
                  aria-invalid={Boolean(fieldErrors.domain)}
                  aria-describedby={fieldErrors.domain ? domainErrorId : undefined}
                />
                {fieldErrors.domain ? (
                  <p id={domainErrorId} className="text-xs text-destructive">
                    {fieldErrors.domain}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2.5">
                <Label htmlFor={linkedinId}>LinkedIn URL</Label>
                <Input
                  className="h-11"
                  id={linkedinId}
                  value={linkedin}
                  onChange={(event) => {
                    setLinkedin(sanitizeInput("linkedin_url", event.target.value));
                    clearFieldError("linkedin_url");
                    clearFieldError("identifiers");
                  }}
                  maxLength={500}
                  inputMode="url"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="linkedin.com/in/name"
                  disabled={pending}
                  aria-invalid={Boolean(fieldErrors.linkedin_url)}
                  aria-describedby={fieldErrors.linkedin_url ? linkedinErrorId : undefined}
                />
                {fieldErrors.linkedin_url ? (
                  <p id={linkedinErrorId} className="text-xs text-destructive">
                    {fieldErrors.linkedin_url}
                  </p>
                ) : null}
              </div>
            </div>
            {fieldErrors.identifiers ? (
              <p role="alert" className="text-xs text-destructive">
                {fieldErrors.identifiers}
              </p>
            ) : null}
          </div>

          {formError !== null ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : null}

          {/* The same two columns as the fields above: the bar under the
              domain, the buttons under the LinkedIn URL. */}
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 sm:items-center">
            <div className="min-w-0">
              {pending ? <RocketProgress stage={stage} rocketRef={rocket.rocketRef} /> : null}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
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
                  fullName.trim() === ""
                }
              >
                Find contact
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    </>
  );
}
