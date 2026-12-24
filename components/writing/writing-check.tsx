"use client";

import { useState } from "react";
import { Loader2Icon, SparklesIcon } from "lucide-react";

import { EmailBody } from "@/components/common/email-body";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { hasTemplateBodyContent } from "@/lib/templates/body";
import {
  isNoChangeWritingPatch,
  isWritingSnapshotCurrent,
  writingPatch,
} from "@/lib/writing/apply";
import {
  DEFAULT_WRITING_TONE,
  WRITING_TONES,
  WRITING_TONE_OPTIONS,
  type WritingApplyPatch,
  type WritingIssue,
  type WritingIssueCode,
  type WritingSuggestion,
  type WritingSnapshot,
  type WritingTone,
} from "@/lib/writing/types";

const GENERIC_ERROR = "The writing check failed. Try again.";

interface WritingCheckProps {
  subject: string;
  body: string;
  onApply: (patch: WritingApplyPatch) => void;
  disabled?: boolean;
  /** False for a surface without a subject field. */
  showSubject?: boolean;
}

type CheckResult =
  | {
      kind: "ready";
      suggestion: WritingSuggestion;
      snapshot: WritingSnapshot;
    }
  | { kind: "rejected"; issues: WritingIssue[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function isWritingTone(value: string): value is WritingTone {
  return (WRITING_TONES as readonly string[]).includes(value);
}

function readSuggestion(payload: unknown): WritingSuggestion | null {
  if (
    !isRecord(payload) ||
    typeof payload.subject !== "string" ||
    typeof payload.body !== "string"
  ) {
    return null;
  }
  return { subject: payload.subject, body: payload.body };
}

function readIssues(payload: unknown): WritingIssue[] {
  if (!isRecord(payload) || !Array.isArray(payload.issues)) return [];

  const issues: WritingIssue[] = [];
  for (const item of payload.issues) {
    if (
      isRecord(item) &&
      (item.field === "subject" || item.field === "body") &&
      typeof item.code === "string" &&
      typeof item.message === "string"
    ) {
      issues.push({
        field: item.field,
        code: item.code as WritingIssueCode,
        message: item.message,
      });
    }
  }
  return issues;
}

function readMessage(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  return typeof payload.message === "string" && payload.message.trim() !== ""
    ? payload.message
    : null;
}

/**
 * Copy-edit assistant: one tone, one Check writing call, one suggested rewrite
 * shown for review. Formatting, links, images, and template attributes are
 * preserved by the server guard; nothing changes until Apply.
 */
export function WritingCheck({
  subject,
  body,
  onApply,
  disabled = false,
  showSubject = true,
}: WritingCheckProps) {
  const [tone, setTone] = useState<WritingTone>(DEFAULT_WRITING_TONE);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);

  const canCheck = !disabled && !pending && hasTemplateBodyContent(body);

  async function runCheck() {
    if (!canCheck) return;

    const snapshot: WritingSnapshot = { subject, body };
    setError(null);
    setResult(null);
    setPending(true);

    try {
      const response = await fetch("/api/writing/check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ subject, body, tone }),
      });

      if (!response.ok) {
        if (response.status === 422) {
          const payload = await readJson(response);
          const issues = readIssues(payload);
          if (issues.length > 0) {
            setResult({ kind: "rejected", issues });
            return;
          }
          setError(readMessage(payload) ?? GENERIC_ERROR);
          return;
        }

        setError(await friendlyApiErrorResponse(response));
        return;
      }

      const suggestion = readSuggestion(await readJson(response));
      if (suggestion === null) {
        setError(GENERIC_ERROR);
        return;
      }

      setResult({ kind: "ready", suggestion, snapshot });
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  const patch =
    result?.kind === "ready"
      ? writingPatch(result.snapshot, result.suggestion)
      : null;
  const current =
    result?.kind === "ready"
      ? isWritingSnapshotCurrent({ subject, body }, result.snapshot)
      : false;
  const noChange = patch !== null && isNoChangeWritingPatch(patch);

  function applySuggestion() {
    if (result?.kind !== "ready" || patch === null || noChange || !current) {
      return;
    }
    onApply(patch);
    setResult(null);
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <Select
          value={tone}
          onValueChange={(value) => {
            if (isWritingTone(value)) setTone(value);
          }}
          disabled={disabled || pending}
        >
          <SelectTrigger className="h-8 w-28" aria-label="Writing tone">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {WRITING_TONE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void runCheck();
          }}
          disabled={!canCheck}
          aria-busy={pending}
        >
          {pending ? (
            <Loader2Icon aria-hidden="true" className="animate-spin" />
          ) : (
            <SparklesIcon aria-hidden="true" />
          )}
          {pending ? "Checking…" : "Check writing"}
        </Button>
      </div>

      {error !== null ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}

      <Dialog
        open={result !== null}
        onOpenChange={(open) => {
          if (!open) setResult(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Check writing</DialogTitle>
            <DialogDescription>
              Fixes grammar and wording. Formatting, links, and template
              attributes are kept.
            </DialogDescription>
          </DialogHeader>

          {result?.kind === "rejected" ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              <p className="font-medium">The rewrite wasn&apos;t usable.</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {[...new Set(result.issues.map((issue) => issue.message))].map(
                  (message) => (
                    <li key={message}>{message}</li>
                  ),
                )}
              </ul>
            </div>
          ) : result?.kind === "ready" ? (
            <div className="space-y-3">
              {showSubject ? (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">Subject</p>
                  {result.suggestion.subject.trim() === "" ? (
                    <p className="text-sm text-muted-foreground">
                      No subject — replies in the thread.
                    </p>
                  ) : (
                    <p className="text-sm text-foreground">
                      {result.suggestion.subject}
                    </p>
                  )}
                </div>
              ) : null}
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Body</p>
                <div className="max-h-72 overflow-auto rounded-md border border-border px-2 py-1">
                  <EmailBody html={result.suggestion.body} text={null} />
                </div>
              </div>
              {noChange ? (
                <p role="status" className="text-sm text-muted-foreground">
                  No changes suggested.
                </p>
              ) : null}
              {!current ? (
                <p role="alert" className="text-sm text-destructive">
                  The email changed since this check. Run it again.
                </p>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setResult(null)}
            >
              Cancel
            </Button>
            {result?.kind === "ready" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    void runCheck();
                  }}
                >
                  Check again
                </Button>
                <Button
                  type="button"
                  onClick={applySuggestion}
                  disabled={noChange || !current}
                >
                  Apply
                </Button>
              </>
            ) : (
              <Button
                type="button"
                onClick={() => {
                  void runCheck();
                }}
              >
                Try again
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
