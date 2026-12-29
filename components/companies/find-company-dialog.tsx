"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  RocketProgress,
  useRocketFall,
} from "@/components/common/rocket-progress";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import {
  COMPANY_STAGES,
  DONE_STAGE,
  FIND_LIMIT_MS,
  FIND_TIMED_OUT,
  type ProgressStage,
} from "@/lib/progress/stages";
import { PROGRESS_TYPE, readProgressResponse } from "@/lib/progress/stream";
import {
  COMPANY_NOTHING_FOUND,
  companyFindSchema,
} from "@/lib/companies/find-schema";
import { sanitizeInput } from "@/lib/leads/format-input";

interface FindCompanyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list the new company is added to. */
  listId: string;
  /** Refreshes the table after the company was created. */
  onAdded: () => void;
}

const GENERIC_ERROR = "Something went wrong. Try again.";
/** Long enough to see the rocket arrive before the dialog closes. */
const ARRIVAL_MS = 600;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Adds a company from a name plus its domain or LinkedIn page. The server fills
 * every other column, the tags, logo and bio before answering.
 */
export function FindCompanyDialog({
  open,
  onOpenChange,
  listId,
  onAdded,
}: FindCompanyDialogProps) {
  const nameId = useId();
  const domainId = useId();
  const linkedinId = useId();
  const nameErrorId = useId();
  const domainErrorId = useId();
  const linkedinErrorId = useId();

  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [added, setAdded] = useState(false);
  const [stage, setStage] = useState<ProgressStage>(COMPANY_STAGES.search);
  const rocket = useRocketFall();
  const requestAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => requestAbort.current?.abort();
  }, []);

  function handleOpenChange(next: boolean) {
    if (!next) {
      // Before the bar goes, while the rocket still has a place to fall from.
      if (pending) rocket.drop();
      // Cancels a running search; it may have saved just before.
      if (pending) onAdded();
      requestAbort.current?.abort();
      requestAbort.current = null;
      setPending(false);
      setName("");
      setDomain("");
      setLinkedin("");
      setFieldErrors({});
      setFormError(null);
      setAdded(false);
    }
    onOpenChange(next);
  }

  function clearFieldError(field: string) {
    setFieldErrors((current) => ({ ...current, [field]: "" }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || added || listId === "") return;

    const parsed = companyFindSchema.safeParse({
      name,
      domain,
      linkedin_url: linkedin,
      list_id: listId,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        next[String(issue.path[0])] ??= issue.message;
      }
      setFieldErrors(next);
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setStage(COMPANY_STAGES.search);
    setPending(true);

    requestAbort.current?.abort();
    const controller = new AbortController();
    requestAbort.current = controller;
    let timedOut = false;
    const limit = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, FIND_LIMIT_MS);

    try {
      const request = await fetch("/api/companies/find", {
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
      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        rocket.drop();
        if (isRecord(payload) && isRecord(payload.field_errors)) {
          setFieldErrors(payload.field_errors as Record<string, string>);
        }
        setFormError(friendlyApiErrorPayload(payload));
        return;
      }

      setStage(DONE_STAGE);
      await new Promise((resolve) => setTimeout(resolve, ARRIVAL_MS));
      if (requestAbort.current !== controller) return;
      onAdded();
      if (isRecord(payload) && payload.found === false) {
        setAdded(true);
        setFormError(COMPANY_NOTHING_FOUND);
        return;
      }
      setName("");
      setDomain("");
      setLinkedin("");
      onOpenChange(false);
    } catch {
      // Closed or cancelled by the user: nothing to report.
      if (controller.signal.aborted && !timedOut) return;
      rocket.drop();
      setFormError(timedOut ? FIND_TIMED_OUT : GENERIC_ERROR);
      // In case it was saved as time ran out.
      if (timedOut) onAdded();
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
          <DialogTitle>Find company</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <div className="space-y-2.5">
            <Label htmlFor={nameId}>Company name</Label>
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
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? nameErrorId : undefined}
            />
            {fieldErrors.name ? (
              <p id={nameErrorId} className="text-xs text-destructive">
                {fieldErrors.name}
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
                  placeholder="linkedin.com/company/acme"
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
                  name.trim() === ""
                }
              >
                Find company
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    </>
  );
}
