"use client";

import { useState, type FormEvent } from "react";

const INPUT_CLASS =
  "w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-[#229DC8] focus:outline-none focus:ring-1 focus:ring-[#229DC8] disabled:opacity-60";

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center rounded bg-[#229DC8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1b87ae] disabled:cursor-not-allowed disabled:opacity-50";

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
    <div className="mx-auto max-w-md rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="text-base font-semibold">Unlock the spike console</h2>
      <p className="mt-2 text-sm text-gray-600">
        Enter the{" "}
        <code className="rounded bg-gray-100 px-1 py-0.5 font-mono text-xs">CRON_SECRET</code>{" "}
        value from your environment.
      </p>
      <p className="mt-1 text-sm text-gray-600">
        This console is temporary. It exists only to verify the M0 Gmail spike and will be
        replaced by the single-account login in M1.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div>
          <label htmlFor="spike-key" className="block text-xs font-medium text-gray-700">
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
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON}>
          {submitting ? "Unlocking…" : "Unlock"}
        </button>
      </form>

      <div className="mt-6 border-t border-gray-200 pt-4">
        <p className="text-xs font-medium text-gray-700">M0 checks</p>
        <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-gray-600">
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
