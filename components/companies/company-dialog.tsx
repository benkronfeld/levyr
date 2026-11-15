"use client";

import { useId, useState, type FormEvent } from "react";
import type { ZodError } from "zod";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  companyCreateSchema,
  companyUpdateSchema,
} from "@/lib/companies/schema";
import type { CompanyRow } from "@/lib/companies/types";

type CompanyDialogMode = "create" | "edit";

interface CompanyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: CompanyDialogMode;
  company?: CompanyRow | null;
  listId?: string | null;
  onSaved: () => void;
}

const ERROR_MESSAGES: Record<string, string> = {
  invalid_list: "That list cannot hold companies.",
  invalid_request: "Check the form and try again.",
  list_not_found: "That list no longer exists. Refresh and try again.",
  company_not_found: "This company no longer exists.",
  internal_error: "Something went wrong. Try again.",
};

function fieldErrorsFromZod(error: ZodError): Record<string, string> {
  const flattened = error.flatten();
  const result: Record<string, string> = {};

  for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) result[key] = messages[0];
  }

  return result;
}

function friendlyMessage(code: string): string {
  return ERROR_MESSAGES[code] ?? "Something went wrong. Try again.";
}

interface ApiFailure {
  message: string;
  fieldErrors: Record<string, string>;
}

async function readFailure(response: Response): Promise<ApiFailure> {
  try {
    const payload: unknown = await response.json();
    if (payload !== null && typeof payload === "object") {
      const record = payload as { error?: unknown; field_errors?: unknown };
      const fieldErrors: Record<string, string> = {};

      if (record.field_errors !== null && typeof record.field_errors === "object") {
        for (const [key, value] of Object.entries(record.field_errors)) {
          if (typeof value === "string") fieldErrors[key] = value;
        }
      }

      const code = typeof record.error === "string" ? record.error : null;
      return {
        fieldErrors,
        message: code === null ? "Something went wrong. Try again." : friendlyMessage(code),
      };
    }
  } catch {
    // Non-JSON error body: keep the generic message.
  }

  return {
    fieldErrors: {},
    message: "Something went wrong. Try again.",
  };
}

function FieldError({ message }: { message?: string }) {
  if (message === undefined) return null;
  return <p className="text-xs text-destructive">{message}</p>;
}

interface CompanyFormProps {
  mode: CompanyDialogMode;
  company: CompanyRow | null;
  listId: string | null;
  onSaved: () => void;
  onCancel: () => void;
}

function CompanyForm({
  mode,
  company,
  listId,
  onSaved,
  onCancel,
}: CompanyFormProps) {
  const nameId = useId();
  const websiteId = useId();
  const locationId = useId();
  const sizeId = useId();

  const [name, setName] = useState(company?.name ?? "");
  const [website, setWebsite] = useState(company?.website ?? "");
  const [location, setLocation] = useState(company?.location ?? "");
  const [size, setSize] = useState(company?.size ?? "");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    if (mode === "edit" && company === null) {
      setError("Something went wrong. Try again.");
      return;
    }

    if (mode === "create" && (listId === null || listId === "")) {
      setError("Choose a list before adding a company.");
      return;
    }

    const values = { name, website, location, size };
    const parsed =
      mode === "create"
        ? companyCreateSchema.safeParse({ ...values, list_id: listId ?? "" })
        : companyUpdateSchema.safeParse(values);

    if (!parsed.success) {
      const clientErrors = fieldErrorsFromZod(parsed.error);
      setFieldErrors(clientErrors);
      // The list is chosen by the page, not shown as a form field.
      if (clientErrors.list_id !== undefined) setError(clientErrors.list_id);
      return;
    }

    setPending(true);
    try {
      const response = await fetch(
        mode === "create" ? "/api/companies" : `/api/companies/${company?.id}`,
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
        const failure = await readFailure(response);
        setFieldErrors(failure.fieldErrors);
        if (Object.keys(failure.fieldErrors).length === 0) {
          setError(failure.message);
        } else if (failure.fieldErrors.list_id !== undefined) {
          setError(failure.fieldErrors.list_id);
        }
        return;
      }

      onSaved();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {mode === "create" ? (
        <input type="hidden" name="list_id" value={listId ?? ""} />
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor={nameId}>Name</Label>
        <Input
          id={nameId}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={200}
          autoComplete="off"
          autoFocus
          required
          aria-invalid={fieldErrors.name !== undefined}
        />
        <FieldError message={fieldErrors.name} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={websiteId}>Website</Label>
          <Input
            id={websiteId}
            type="text"
            inputMode="url"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
            placeholder="acme.com"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={fieldErrors.website !== undefined}
          />
          <FieldError message={fieldErrors.website} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={sizeId}>Size</Label>
          <Input
            id={sizeId}
            value={size}
            onChange={(event) => setSize(event.target.value)}
            placeholder="e.g. 10-50"
            maxLength={100}
            autoComplete="off"
            aria-invalid={fieldErrors.size !== undefined}
          />
          <FieldError message={fieldErrors.size} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={locationId}>Location</Label>
        <Input
          id={locationId}
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          placeholder="City, state"
          maxLength={200}
          autoComplete="off"
          aria-invalid={fieldErrors.location !== undefined}
        />
        <FieldError message={fieldErrors.location} />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant={mode === "create" ? "brand" : "default"}
          disabled={pending || name.trim().length === 0}
        >
          {pending
            ? "Saving..."
            : mode === "create"
              ? "Add company"
              : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CompanyDialog({
  open,
  onOpenChange,
  mode,
  company = null,
  listId = null,
  onSaved,
}: CompanyDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "New company" : "Edit company"}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Add a company to the selected list."
              : "Update the company's details. Its lists and tags stay the same."}
          </DialogDescription>
        </DialogHeader>
        <CompanyForm
          key={mode === "create" ? "create" : (company?.id ?? "edit")}
          mode={mode}
          company={company}
          listId={listId}
          onSaved={onSaved}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
