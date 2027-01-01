"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon, Trash2Icon } from "lucide-react";
import type { ZodError } from "zod";

import { TemplateComposer } from "@/components/templates/template-composer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  friendlyApiErrorPayload,
  friendlyApiErrorResponse,
} from "@/lib/api/error-copy";
import {
  TEMPLATE_NAME_MAX,
  templateCreateSchema,
  templateUpdateSchema,
} from "@/lib/templates/schema";
import type { TemplateRow } from "@/lib/templates/types";
import { cn } from "@/lib/utils";

const TEMPLATES_PATH = "/sequences/templates";
const GENERIC_ERROR = "Something went wrong. Try again.";

interface TemplateEditorProps {
  mode: "create" | "edit";
  template?: TemplateRow;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** First message per field, matching the dialogs' shared-schema handling. */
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

function readFieldErrors(payload: unknown): Record<string, string> {
  if (!isRecord(payload) || !isRecord(payload.field_errors)) return {};

  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(payload.field_errors)) {
    if (typeof value === "string" && value !== "") result[key] = value;
  }
  return result;
}

export function TemplateEditor({ mode, template }: TemplateEditorProps) {
  const router = useRouter();

  const nameId = useId();
  const nameErrorId = useId();

  const [name, setName] = useState(template?.name ?? "");
  const [subject, setSubject] = useState(template?.subject ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePending, setDeletePending] = useState(false);

  const editId = template?.id;

  async function handleDelete() {
    if (editId === undefined) return;

    setDeletePending(true);
    setFormError(null);

    try {
      const response = await fetch(`/api/templates/${editId}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      // A 404 means the template is already gone; treat it as success.
      if (!response.ok && response.status !== 404) {
        setFormError(await friendlyApiErrorResponse(response));
        setConfirmDelete(false);
        return;
      }

      router.push(TEMPLATES_PATH);
      router.refresh();
    } catch {
      setFormError(GENERIC_ERROR);
      setConfirmDelete(false);
    } finally {
      setDeletePending(false);
    }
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
    setFormError(null);

    if (mode === "edit" && editId === undefined) {
      setFormError(GENERIC_ERROR);
      return;
    }

    const values = { name, subject, body };
    const parsed =
      mode === "create"
        ? templateCreateSchema.safeParse(values)
        : templateUpdateSchema.safeParse(values);

    if (!parsed.success) {
      setFieldErrors(toFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setPending(true);

    try {
      const response = await fetch(
        mode === "create" ? "/api/templates" : `/api/templates/${editId ?? ""}`,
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

        const serverFieldErrors = readFieldErrors(payloadValue);
        if (Object.keys(serverFieldErrors).length > 0) {
          setFieldErrors(serverFieldErrors);
        } else {
          setFormError(friendlyApiErrorPayload(payloadValue));
        }
        return;
      }

      router.push(TEMPLATES_PATH);
      router.refresh();
    } catch {
      setFormError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex min-h-[3.0625rem] flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={TEMPLATES_PATH}
            aria-label="Back to templates"
            // The arrow's tip lines up with the "T" of "Template name" below.
            className="-ml-[8.5px] inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
          </Link>
          <h1 className="text-lg font-medium tracking-tight text-foreground">
            {mode === "create" ? "Create template" : "Edit template"}
          </h1>
        </div>
        <div className="equal-row items-center gap-2">
          {mode === "edit" && editId !== undefined ? (
            // The first click asks, the second deletes. Leaving the button or
            // pressing Escape calls it off.
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (confirmDelete) void handleDelete();
                else setConfirmDelete(true);
              }}
              onBlur={() => setConfirmDelete(false)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setConfirmDelete(false);
              }}
              disabled={pending || deletePending}
              className="px-3 text-destructive hover:text-red-300 focus-visible:text-red-300"
            >
              {/* Both labels hold their place, so the button never resizes. One
                  rises out as the other rises in. */}
              <span className="grid justify-items-center *:col-start-1 *:row-start-1">
                <span
                  className={cn(
                    "flex items-center gap-2",
                    "transition-[opacity,translate,visibility] duration-200 ease-out motion-reduce:transition-none",
                    confirmDelete && "invisible -translate-y-2 opacity-0",
                  )}
                >
                  <Trash2Icon aria-hidden="true" className="size-4" />
                  Delete
                </span>
                <span
                  className={cn(
                    "transition-[opacity,translate,visibility] duration-200 ease-out motion-reduce:transition-none",
                    !confirmDelete && "invisible translate-y-2 opacity-0",
                  )}
                >
                  Confirm?
                </span>
              </span>
            </Button>
          ) : null}
          <Button type="submit" form="template-editor-form" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <form
        id="template-editor-form"
        onSubmit={handleSubmit}
        className="flex flex-col gap-4"
        noValidate
      >
        <div className="space-y-3">
          <Label htmlFor={nameId}>Template name</Label>
          <Input
            id={nameId}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              clearFieldError("name");
            }}
            placeholder="e.g. Intro — networking"
            maxLength={TEMPLATE_NAME_MAX}
            autoComplete="off"
            autoFocus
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

        <TemplateComposer
          subject={subject}
          body={body}
          onSubjectChange={(value) => {
            setSubject(value);
            clearFieldError("subject");
          }}
          onBodyChange={(value) => {
            setBody(value);
            clearFieldError("body");
          }}
          subjectError={fieldErrors.subject}
          bodyError={fieldErrors.body}
        />

        {formError !== null ? (
          <div
            role="alert"
            className="text-sm text-destructive"
          >
            {formError}
          </div>
        ) : null}
      </form>

    </div>
  );
}
