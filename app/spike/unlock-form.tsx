"use client";

import { useState, type FormEvent } from "react";

const INPUT_CLASS =
  "w-full rounded border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60";

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center rounded bg-brand px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50";

function readServerError(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return null;
  }
  const error = (payload as { error?: unknown }).error;
  return typeof error === "string" && error.length > 0 ? error : null;
}

export function UnlockForm() {
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/spike/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
        credentials: "same-origin",
      });

      if (response.ok) {
        window.location.reload();
        return;
      }

      if (response.status === 401) {
        setError("Incorrect key");
        return;
      }

      let message = `Unlock failed (HTTP ${response.status})`;
      try {
        const payload: unknown = await response.json();
        const serverError = readServerError(payload);
        if (serverError) message = `${serverError} (HTTP ${response.status})`;
      } catch {
        // Keep the status-based message when the response body is not JSON.
      }
      setError(message);
    } catch {
      setError("Network error. Check the connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-lg border border-border bg-card p-6">
      <h2 className="text-base font-semibold">Unlock the spike console</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Enter the{" "}
        <code className="rounded bg-secondary px-1 py-0.5 font-mono text-xs">CRON_SECRET</code>{" "}
        value from your environment.
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        This console is temporary. It exists only to verify the M0 Gmail spike and will be
        replaced by the single-account login in M1.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div>
          <label htmlFor="spike-key" className="block text-xs font-medium text-foreground/90">
            Key
          </label>
          <input
            id="spike-key"
            name="key"
            type="password"
            autoComplete="current-password"
            required
            value={key}
            onChange={(event) => setKey(event.target.value)}
            disabled={submitting}
            className={`${INPUT_CLASS} mt-1`}
          />
        </div>

        {error ? (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON}>
          {submitting ? "Unlocking…" : "Unlock"}
        </button>
      </form>

      <div className="mt-6 border-t border-border pt-4">
        <p className="text-xs font-medium text-foreground/90">M0 checks</p>
        <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
          <li>Both mailboxes complete OAuth.</li>
          <li>A test email arrives in a real inbox, not spam.</li>
          <li>A reply appears via history.list with the correct thread ID.</li>
          <li>A bad address produces a detectable mailer-daemon.</li>
          <li>OAuth consent is “in production” and the refresh token survives 7 days.</li>
        </ol>
      </div>
    </div>
  );
}
