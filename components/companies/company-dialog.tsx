"use client";

import { useId, useState, type FormEvent } from "react";
import type { ZodError } from "zod";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { sanitizeInput } from "@/lib/leads/format-input";
import { Label } from "@/components/ui/label";
import { companyUpdateSchema } from "@/lib/companies/schema";
import type { CompanyRow } from "@/lib/companies/types";

interface CompanyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  company: CompanyRow;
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
  company: CompanyRow;
  onSaved: () => void;
  onCancel: () => void;
}

function CompanyForm({ company, onSaved, onCancel }: CompanyFormProps) {
  const nameId = useId();
  const websiteId = useId();
  const locationId = useId();
  const industryId = useId();
  const sizeId = useId();
  const linkedinId = useId();

  const [name, setName] = useState(company.name);
  const [website, setWebsite] = useState(company.website ?? "");
  const [location, setLocation] = useState(company.location ?? "");
  const [industry, setIndustry] = useState(company.industry ?? "");
  const [size, setSize] = useState(company.size ?? "");
  const [linkedin, setLinkedin] = useState(company.linkedin_url ?? "");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsed = companyUpdateSchema.safeParse({
      name,
      website,
      location,
      industry,
      size,
      linkedin_url: linkedin,
    });

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromZod(parsed.error));
      return;
    }

    setPending(true);
    try {
      const response = await fetch(`/api/companies/${company.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(parsed.data),
      });

      if (!response.ok) {
        const failure = await readFailure(response);
        setFieldErrors(failure.fieldErrors);
        if (Object.keys(failure.fieldErrors).length === 0) {
          setError(failure.message);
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
      <div className="space-y-1.5">
        <Label htmlFor={nameId}>Name</Label>
        <Input
          id={nameId}
          value={name}
          onChange={(event) => setName(sanitizeInput("text", event.target.value))}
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
            onChange={(event) => setWebsite(sanitizeInput("website", event.target.value))}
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
            onChange={(event) => setSize(sanitizeInput("text", event.target.value))}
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
          onChange={(event) => setLocation(sanitizeInput("text", event.target.value))}
          placeholder="City, state"
          maxLength={200}
          autoComplete="off"
          aria-invalid={fieldErrors.location !== undefined}
        />
        <FieldError message={fieldErrors.location} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={industryId}>Industry</Label>
        <Input
          id={industryId}
          value={industry}
          onChange={(event) =>
            setIndustry(sanitizeInput("text", event.target.value))
          }
          placeholder="e.g. Fintech"
          maxLength={100}
          autoComplete="off"
          aria-invalid={fieldErrors.industry !== undefined}
        />
        <FieldError message={fieldErrors.industry} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={linkedinId}>LinkedIn URL</Label>
        <Input
          id={linkedinId}
          type="text"
          inputMode="url"
          value={linkedin}
          onChange={(event) =>
            setLinkedin(sanitizeInput("linkedin_url", event.target.value))
          }
          placeholder="linkedin.com/company/name"
          maxLength={500}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={fieldErrors.linkedin_url !== undefined}
        />
        <FieldError message={fieldErrors.linkedin_url} />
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
        <Button type="submit" disabled={pending || name.trim().length === 0}>
          {pending ? "Saving..." : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Edits an existing company's own fields; membership is changed elsewhere. */
export function CompanyDialog({
  open,
  onOpenChange,
  company,
  onSaved,
}: CompanyDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Edit company</DialogTitle>
        </DialogHeader>
        <CompanyForm
          key={company.id}
          company={company}
          onSaved={onSaved}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
