"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import { settingsUpdateSchema } from "@/lib/settings/schema";

const GENERIC_ERROR = "Something went wrong. Try again.";
const FIELD = "wondev_monthly_budget_usd";

function serverFieldError(payload: unknown): string | null {
  const errors = (payload as { field_errors?: Record<string, unknown> } | null)
    ?.field_errors;
  const message = errors?.[FIELD];
  return typeof message === "string" && message !== "" ? message : null;
}

/** The won.dev monthly budget. An empty input clears it. */
export function WondevBudgetForm({ budget }: { budget: number | null }) {
  const router = useRouter();
  const inputId = useId();
  const noteId = useId();

  const [value, setValue] = useState(budget === null ? "" : String(budget));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);

    const trimmed = value.trim();
    const parsed = settingsUpdateSchema.safeParse({
      // Text that is not a number becomes NaN, which the schema rejects.
      [FIELD]: trimmed === "" ? null : Number(trimmed),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? GENERIC_ERROR);
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(parsed.data),
      });

      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null);
        setError(
          serverFieldError(payload) ??
            friendlyApiErrorPayload(payload, GENERIC_ERROR),
        );
        return;
      }

      setSaved(true);
      router.refresh();
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
      <div className="space-y-1">
        <Label htmlFor={inputId}>won.dev monthly budget</Label>
        <p id={noteId} className="text-sm text-muted-foreground">
          The usage bar in the account menu fills against this.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <div className="relative w-40">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
          >
            $
          </span>
          <Input
            id={inputId}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setError(null);
              setSaved(false);
            }}
            className="pl-7 tabular-nums"
            disabled={pending}
            aria-invalid={error !== null}
            aria-describedby={noteId}
          />
        </div>
        <Button type="submit" variant="brand" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {saved ? (
          <span role="status" className="text-sm text-emerald-300">
            Saved.
          </span>
        ) : null}
      </div>
      {error !== null ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
