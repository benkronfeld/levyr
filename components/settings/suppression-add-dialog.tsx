"use client";

import { useId, useState, type FormEvent } from "react";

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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import {
  suppressionCreateSchema,
  SUPPRESSION_REASONS,
  type SuppressionReason,
} from "@/lib/settings/schema";

const GENERIC_ERROR = "Something went wrong. Try again.";

type EntryKind = "email" | "domain";

interface SuppressionAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

function FieldError({ message }: { message?: string }) {
  if (message === undefined) return null;
  return <p className="text-xs text-destructive">{message}</p>;
}

function reasonLabel(reason: SuppressionReason): string {
  return reason.charAt(0).toUpperCase() + reason.slice(1);
}

interface SuppressionFormProps {
  onSaved: () => void;
  onCancel: () => void;
}

function SuppressionForm({ onSaved, onCancel }: SuppressionFormProps) {
  const kindId = useId();
  const valueId = useId();
  const reasonId = useId();

  const [kind, setKind] = useState<EntryKind>("email");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState<SuppressionReason>("manual");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function clearValueError() {
    setFieldErrors((current) => {
      if (!("value" in current)) return current;
      const next = { ...current };
      delete next.value;
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsed = suppressionCreateSchema.safeParse(
      kind === "email"
        ? { email: value, reason }
        : { domain: value, reason },
    );

    if (!parsed.success) {
      const flattened = parsed.error.flatten();
      const valueMessage =
        flattened.fieldErrors.email?.[0] ?? flattened.fieldErrors.domain?.[0];
      const reasonMessage = flattened.fieldErrors.reason?.[0];
      setFieldErrors({
        ...(valueMessage !== undefined ? { value: valueMessage } : {}),
        ...(reasonMessage !== undefined ? { reason: reasonMessage } : {}),
      });
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/suppression", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(parsed.data),
      });

      if (!response.ok) {
        setError(await friendlyApiErrorResponse(response));
        return;
      }

      onSaved();
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor={kindId}>Entry type</Label>
        <Select
          value={kind}
          onValueChange={(next) => {
            setKind(next === "domain" ? "domain" : "email");
            clearValueError();
          }}
          disabled={pending}
        >
          <SelectTrigger id={kindId} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="email">Email address</SelectItem>
            <SelectItem value="domain">Domain</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={valueId}>
          {kind === "email" ? "Email address" : "Domain"}
        </Label>
        <Input
          id={valueId}
          type={kind === "email" ? "email" : "text"}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            clearValueError();
          }}
          placeholder={kind === "email" ? "person@example.com" : "example.com"}
          autoComplete="off"
          spellCheck={false}
          autoFocus
          disabled={pending}
          aria-invalid={fieldErrors.value !== undefined}
        />
        <FieldError message={fieldErrors.value} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={reasonId}>Reason</Label>
        <Select
          value={reason}
          onValueChange={(next) => {
            setReason(next as SuppressionReason);
          }}
          disabled={pending}
        >
          <SelectTrigger id={reasonId} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SUPPRESSION_REASONS.map((option) => (
              <SelectItem key={option} value={option}>
                {reasonLabel(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError message={fieldErrors.reason} />
      </div>

      {error !== null ? (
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
        <Button type="submit" variant="brand" disabled={pending}>
          {pending ? "Adding..." : "Add entry"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Dialog for adding one email or domain to the suppression list. */
export function SuppressionAddDialog({
  open,
  onOpenChange,
  onSaved,
}: SuppressionAddDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add suppression entry</DialogTitle>
          <DialogDescription>
            No sequence will email an address or domain on this list.
          </DialogDescription>
        </DialogHeader>
        <SuppressionForm
          key={open ? "open" : "closed"}
          onSaved={onSaved}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
