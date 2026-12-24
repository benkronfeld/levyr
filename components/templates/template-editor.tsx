"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon, Trash2Icon } from "lucide-react";
import type { ZodError } from "zod";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { TemplateComposer } from "@/components/templates/template-composer";
import { WritingCheck } from "@/components/writing/writing-check";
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
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const editId = template?.id;

  async function handleDelete() {
    if (editId === undefined) return;

    setDeletePending(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/templates/${editId}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      // A 404 means the template is already gone; treat it as success.
      if (!response.ok && response.status !== 404) {
        setDeleteError(await friendlyApiErrorResponse(response));
        return;
      }

      setConfirmDelete(false);
      router.push(TEMPLATES_PATH);
      router.refresh();
    } catch {
      setDeleteError(GENERIC_ERROR);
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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={TEMPLATES_PATH}
            aria-label="Back to templates"
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
          </Link>
          <h1 className="text-lg font-medium tracking-tight text-foreground">
            {mode === "create" ? "New template" : "Edit template"}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {mode === "edit" && editId !== undefined ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDeleteError(null);
                setConfirmDelete(true);
              }}
              disabled={pending}
              className="text-destructive hover:text-destructive"
            >
              <Trash2Icon aria-hidden="true" />
              Delete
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
        className="flex w-full max-w-3xl flex-col gap-4"
        noValidate
      >
        <div className="space-y-1.5">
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

        <WritingCheck
          subject={subject}
          body={body}
          disabled={pending}
          onApply={(patch) => {
            if (patch.subject !== undefined) {
              setSubject(patch.subject);
              clearFieldError("subject");
            }
            if (patch.body !== undefined) {
              setBody(patch.body);
              clearFieldError("body");
            }
          }}
        />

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
            className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {formError}
          </div>
        ) : null}
      </form>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmDelete(false);
            setDeleteError(null);
          }
        }}
        title={`Delete "${name}"?`}
        description={
          deleteError ??
          "This permanently removes the template. Templates used by a sequence step cannot be deleted."
        }
        confirmLabel="Delete"
        onConfirm={() => {
          void handleDelete();
        }}
        pending={deletePending}
        destructive
      />
    </div>
  );
}
