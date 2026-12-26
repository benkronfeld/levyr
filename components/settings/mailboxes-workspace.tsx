/* eslint-disable @next/next/no-html-link-for-pages -- OAuth start and reconnect
   must be a full document navigation, not client-side routing. */
"use client";

import { useCallback, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EditableCell } from "@/components/common/editable-cell";
import { EmptyState } from "@/components/common/empty-state";
import { MailboxStatusBadge } from "@/components/settings/status-badge";
import { tokenAgeDays } from "@/components/settings/format";
import { oauthErrorText } from "@/components/settings/oauth-errors";
import { TemplateComposer } from "@/components/templates/template-composer";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import type { MailboxPublic } from "@/lib/gmail/types";
import { mailboxCapSchema } from "@/lib/settings/schema";

const GENERIC_ERROR = "Something went wrong. Try again.";
const DAY_8_THRESHOLD_DAYS = 7;

interface MailboxesWorkspaceProps {
  mailboxes: MailboxPublic[];
  connected: string | null;
  errorCode: string | null;
  /** Server render timestamp (ms) so token ages match on the client. */
  referenceNow: number;
  /** The public demo: connect, reconnect and disconnect are off. */
  connectionsDisabled?: boolean;
  /** Rendered to the right of the connect button. */
  headerAction?: ReactNode;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readSavedCap(payload: unknown, fallback: number): number {
  if (!isRecord(payload) || !isRecord(payload.mailbox)) return fallback;
  const value = payload.mailbox.daily_cap;
  return typeof value === "number" ? value : fallback;
}

function validateCap(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "") return "Enter a daily cap.";
  const numeric = Number(trimmed);
  if (!Number.isFinite(numeric)) return "Enter a whole number.";
  const parsed = mailboxCapSchema.safeParse({ daily_cap: numeric });
  if (!parsed.success) {
    return parsed.error.issues[0]?.message ?? "Enter a daily cap between 0 and 1000.";
  }
  return null;
}

function InfoBanner({
  tone,
  children,
}: {
  tone: "success" | "error";
  children: ReactNode;
}) {
  const palette =
    tone === "success"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
      : "border-red-500/40 bg-red-500/15 text-red-300";

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-lg border px-4 py-3 text-sm ${palette}`}
    >
      {children}
    </div>
  );
}

/** Mailbox list with inline daily-cap editing, reconnect, and disconnect. */
export function MailboxesWorkspace({
  mailboxes,
  connected,
  errorCode,
  referenceNow,
  connectionsDisabled = false,
  headerAction,
}: MailboxesWorkspaceProps) {
  const router = useRouter();
  const [disconnectTarget, setDisconnectTarget] = useState<MailboxPublic | null>(
    null,
  );
  const [disconnectPending, setDisconnectPending] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);

  const [signatureTarget, setSignatureTarget] = useState<MailboxPublic | null>(
    null,
  );
  const [signatureDraft, setSignatureDraft] = useState("");
  const [signaturePending, setSignaturePending] = useState(false);
  const [signatureError, setSignatureError] = useState<string | null>(null);

  const saveCap = useCallback(
    async (mailboxId: string, value: string) => {
      const parsed = mailboxCapSchema.safeParse({ daily_cap: Number(value) });
      if (!parsed.success) throw new Error("Enter a valid daily cap.");

      const response = await fetch(`/api/mailboxes/${mailboxId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(parsed.data),
      });

      if (!response.ok) {
        throw new Error(await friendlyApiErrorResponse(response));
      }

      const saved = readSavedCap(await response.json(), parsed.data.daily_cap);
      router.refresh();
      return String(saved);
    },
    [router],
  );

  async function handleDisconnect() {
    if (disconnectTarget === null) return;

    setDisconnectPending(true);
    setDisconnectError(null);

    try {
      const response = await fetch(`/api/mailboxes/${disconnectTarget.id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      // A 404 means the mailbox is already gone; treat it as success.
      if (!response.ok && response.status !== 404) {
        setDisconnectError(await friendlyApiErrorResponse(response));
        return;
      }

      setDisconnectTarget(null);
      router.refresh();
    } catch {
      setDisconnectError(GENERIC_ERROR);
    } finally {
      setDisconnectPending(false);
    }
  }

  function openSignature(mailbox: MailboxPublic) {
    setSignatureError(null);
    setSignatureDraft(mailbox.signature ?? "");
    setSignatureTarget(mailbox);
  }

  function closeSignature() {
    if (signaturePending) return;
    setSignatureTarget(null);
    setSignatureError(null);
  }

  async function handleSaveSignature() {
    if (signatureTarget === null) return;

    setSignaturePending(true);
    setSignatureError(null);

    try {
      const response = await fetch(`/api/mailboxes/${signatureTarget.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ signature: signatureDraft }),
      });

      if (!response.ok) {
        setSignatureError(await friendlyApiErrorResponse(response));
        return;
      }

      setSignatureTarget(null);
      router.refresh();
    } catch {
      setSignatureError(GENERIC_ERROR);
    } finally {
      setSignaturePending(false);
    }
  }

  const connectButton = connectionsDisabled ? (
    <Button type="button" variant="brand" className="shrink-0" disabled>
      <PlusIcon aria-hidden="true" />
      <span>
        Connect<span className="hidden sm:inline"> mailbox</span>
      </span>
    </Button>
  ) : (
    <Button asChild variant="brand" className="shrink-0">
      <a href="/api/mailboxes/connect">
        <PlusIcon aria-hidden="true" />
        <span>
          Connect<span className="hidden sm:inline"> mailbox</span>
        </span>
      </a>
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-[3.0625rem] border-b border-border pb-3">
        <h1 className="text-lg font-medium tracking-tight text-foreground">Mailboxes</h1>
        <div className="ml-auto flex items-center gap-2">
          {connectButton}
          {headerAction}
        </div>
      </div>

      {connected !== null || errorCode !== null ? (
        <div className="space-y-3">
          {connected !== null ? (
            <InfoBanner tone="success">
              Mailbox connected:{" "}
              <span className="font-medium">{connected}</span>.
            </InfoBanner>
          ) : null}
          {errorCode !== null ? (
            <InfoBanner tone="error">{oauthErrorText(errorCode)}</InfoBanner>
          ) : null}
        </div>
      ) : null}

      {mailboxes.length === 0 ? (
        <EmptyState
          title="No mailboxes connected"
          action={
            <Button asChild variant="brand">
              <a href="/api/mailboxes/connect">Connect mailbox</a>
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted hover:bg-accent">
                <TableHead scope="col">Mailbox</TableHead>
                <TableHead scope="col">Status</TableHead>
                <TableHead scope="col">Daily Cap</TableHead>
                <TableHead scope="col">Token Age</TableHead>
                <TableHead scope="col">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {mailboxes.map((mailbox) => {
                const age = tokenAgeDays(mailbox.token_issued_at, referenceNow);

                return (
                  <TableRow key={mailbox.id}>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => openSignature(mailbox)}
                        className="cursor-pointer rounded-sm text-left text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-inset focus-visible:outline-none"
                      >
                        {mailbox.address}
                      </button>
                    </TableCell>
                    <TableCell>
                      <MailboxStatusBadge status={mailbox.status} />
                    </TableCell>
                    <TableCell>
                      <EditableCell
                        value={String(mailbox.daily_cap)}
                        fieldLabel="daily cap"
                        rowLabel={mailbox.address}
                        onSave={(value) => saveCap(mailbox.id, value)}
                        validate={validateCap}
                        inputType="number"
                        displayClassName="tabular-nums"
                      />
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {age === null
                        ? "—"
                        : `${age} ${age === 1 ? "day" : "days"}`}
                      {age !== null && age >= DAY_8_THRESHOLD_DAYS ? (
                        <p className="mt-0.5 text-xs text-amber-300">
                          day-8 check due
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="equal-row items-center gap-1">
                        {mailbox.status === "paused" && !connectionsDisabled ? (
                          <Button asChild variant="outline" size="sm">
                            <a
                              href={`/api/mailboxes/connect?login_hint=${encodeURIComponent(
                                mailbox.address,
                              )}`}
                            >
                              Reconnect
                            </a>
                          </Button>
                        ) : null}
                        {mailbox.status === "disconnected" ? null : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            disabled={connectionsDisabled}
                            onClick={() => {
                              setDisconnectError(null);
                              setDisconnectTarget(mailbox);
                            }}
                          >
                            Disconnect
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <ConfirmDialog
        open={disconnectTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDisconnectTarget(null);
            setDisconnectError(null);
          }
        }}
        title={
          disconnectTarget === null
            ? "Disconnect mailbox?"
            : `Disconnect ${disconnectTarget.address}?`
        }
        description={
          disconnectError ??
          "Sending stops immediately and the mailbox is marked disconnected. The stored token is kept, so you can connect the address again later."
        }
        confirmLabel="Disconnect"
        onConfirm={() => {
          void handleDisconnect();
        }}
        pending={disconnectPending}
        destructive
      />

      <Dialog
        open={signatureTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeSignature();
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Signature</DialogTitle>
            <DialogDescription>{signatureTarget?.address}</DialogDescription>
          </DialogHeader>

          <TemplateComposer
            body={signatureDraft}
            onBodyChange={setSignatureDraft}
            showSubject={false}
            showAttributes={false}
            toolbar="minimal"
            bodyLabel="Signature"
            editorMinHeightClass="min-h-[200px]"
            disabled={signaturePending}
          />

          {signatureError !== null ? (
            <p role="alert" className="text-sm text-destructive">
              {signatureError}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={signaturePending}
              onClick={closeSignature}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={signaturePending}
              aria-busy={signaturePending}
              onClick={() => {
                void handleSaveSignature();
              }}
            >
              {signaturePending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
