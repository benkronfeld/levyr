"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import type {
  CheckStatus,
  CheckTarget,
  TwoDayReport,
} from "@/lib/health/two-day/types";
import { cn } from "@/lib/utils";

const STATUS_BADGE: Record<CheckStatus, { label: string; className: string }> =
  {
    pass: { label: "Pass", className: "bg-brand text-black" },
    warn: { label: "Warn", className: "bg-amber-200 text-black" },
    fail: { label: "Fail", className: "bg-destructive text-white" },
  };

const TARGETS: [CheckTarget, string][] = [
  ["app", "App"],
  ["demo", "Demo"],
];

/** The body of the Two-day checks panel: when, what, and Run now. */
export function TwoDayChecks({
  report,
  formatWhen,
}: {
  /** Null when the results could not be loaded. */
  report: TwoDayReport | null;
  formatWhen: (value: string | null) => string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runNow() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/health/checks/run", {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null);
        setError(friendlyApiErrorPayload(payload));
        return;
      }
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setPending(false);
    }
  }

  let summary = "The results could not be loaded.";
  if (report !== null) {
    summary =
      report.lastRunAt === null
        ? "Not run yet."
        : `Last run ${formatWhen(report.lastRunAt)}.`;
    if (report.nextDueAt !== null) {
      summary += ` Next due ${formatWhen(report.nextDueAt)}.`;
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 px-4 py-2">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          {summary}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => void runNow()}
        >
          {pending ? "Running..." : "Run now"}
        </Button>
        {error !== null ? (
          <p role="status" className="basis-full text-sm text-foreground">
            {error}
          </p>
        ) : null}
      </div>
      {report !== null && report.results.length > 0 ? (
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-border">
          {TARGETS.map(([target, name]) => {
            const results = report.results.filter(
              (result) => result.target === target,
            );
            if (results.length === 0) return null;
            return (
              <div key={target}>
                <h3 className="px-4 pt-2 text-xs font-medium text-muted-foreground">
                  {name}
                </h3>
                <ul className="divide-y divide-border">
                  {results.map((result) => {
                    const badge = STATUS_BADGE[result.status];
                    return (
                      <li
                        key={result.key}
                        className="flex items-center gap-3 px-4 py-2 text-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-foreground">{result.label}</p>
                          {result.detail ? (
                            <p className="break-words text-xs text-muted-foreground">
                              {result.detail}
                            </p>
                          ) : null}
                        </div>
                        <span
                          className={cn(
                            "rounded-sm px-2 py-0.5 text-xs font-medium",
                            badge.className,
                          )}
                        >
                          {badge.label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}
    </>
  );
}
