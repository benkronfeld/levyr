"use client";

import { useId, useRef, useState, type FormEvent } from "react";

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

const GENERIC_ERROR = "Something went wrong. Try again.";

interface ImportUrlDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  label: string;
  placeholder: string;
  submitLabel?: string;
  /** Returns an inline error message, or null on success. */
  onSubmit: (url: string, signal: AbortSignal) => Promise<string | null>;
}

/**
 * One LinkedIn URL in, one import request out. The caller owns the request and
 * the success handoff; this component owns pending, inline errors, and aborting
 * when the dialog closes.
 */
export function ImportUrlDialog({
  open,
  onOpenChange,
  title,
  label,
  placeholder,
  submitLabel = "Import",
  onSubmit,
}: ImportUrlDialogProps) {
  const inputId = useId();
  const errorId = useId();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  function handleOpenChange(next: boolean) {
    if (!next) {
      abortRef.current?.abort();
      abortRef.current = null;
      setUrl("");
      setError(null);
      setPending(false);
    }
    onOpenChange(next);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (url.trim() === "") {
      setError("Paste a LinkedIn URL.");
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setPending(true);

    try {
      const message = await onSubmit(url.trim(), controller.signal);
      if (controller.signal.aborted) return;
      if (message !== null) {
        setError(message);
        return;
      }
      setUrl("");
      onOpenChange(false);
    } catch {
      if (!controller.signal.aborted) setError(GENERIC_ERROR);
    } finally {
      abortRef.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor={inputId}>{label}</Label>
            <Input
              id={inputId}
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={placeholder}
              maxLength={500}
              autoFocus
              spellCheck={false}
              aria-invalid={error !== null}
              aria-describedby={error !== null ? errorId : undefined}
            />
            {error !== null ? (
              <p id={errorId} role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button type="submit" variant="brand" disabled={pending}>
              {pending ? "Importing..." : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
