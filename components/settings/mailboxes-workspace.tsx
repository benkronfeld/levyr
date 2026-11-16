/* eslint-disable @next/next/no-html-link-for-pages -- OAuth start and reconnect
   must be a full document navigation, not client-side routing. */
"use client";

import { useCallback, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EditableCell } from "@/components/common/editable-cell";
import { EmptyState } from "@/components/common/empty-state";
import { MailboxStatusBadge } from "@/components/settings/status-badge";
import {
  formatSettingDateTime,
  tokenAgeDays,
} from "@/components/settings/format";
import { oauthErrorText } from "@/components/settings/oauth-errors";
import { Button } from "@/components/ui/button";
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
  /** `settings.default_daily_cap`, shown as a hint for new mailboxes. */
  defaultDailyCap: number;
  connected: string | null;
  errorCode: string | null;
  /** Server render timestamp (ms) so token ages match on the client. */
  referenceNow: number;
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
      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
      : "border-red-300 bg-red-50 text-red-900";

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
  defaultDailyCap,
  connected,
  errorCode,
  referenceNow,
}: MailboxesWorkspaceProps) {
  const router = useRouter();
  const [disconnectTarget, setDisconnectTarget] = useState<MailboxPublic | null>(
    null,
  );
  const [disconnectPending, setDisconnectPending] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);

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

  const connectButton = (
    <Button asChild variant="brand" className="shrink-0">
      <a href="/api/mailboxes/connect">
        <PlusIcon aria-hidden="true" />
        Connect mailbox
      </a>
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-200 pb-3">
        <h1 className="text-lg font-medium tracking-tight text-black">Mailboxes</h1>
        <div className="ml-auto flex items-center gap-2">{connectButton}</div>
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

      <p className="text-sm text-gray-600">
        New mailboxes start with a daily cap of{" "}
        <span className="font-medium text-black">{defaultDailyCap}</span>. Click a
        mailbox&apos;s daily cap to change it; the next tick uses the new value.
      </p>

      {mailboxes.length === 0 ? (
        <EmptyState
          title="No mailboxes connected"
          description="Connect a Gmail mailbox to start sending sequences from it."
          action={
            <Button asChild variant="brand">
              <a href="/api/mailboxes/connect">Connect mailbox</a>
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50 hover:bg-gray-50">
                <TableHead scope="col">Mailbox</TableHead>
                <TableHead scope="col">Status</TableHead>
                <TableHead scope="col">Daily cap</TableHead>
                <TableHead scope="col">Next send</TableHead>
                <TableHead scope="col">Token age</TableHead>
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
                    <TableCell className="whitespace-normal">
                      <span className="break-all text-sm font-medium text-black">
                        {mailbox.address}
                      </span>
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
                    <TableCell className="text-sm text-gray-600">
                      {mailbox.next_send_not_before === null
                        ? "—"
                        : `next send after ${formatSettingDateTime(
                            mailbox.next_send_not_before,
                          )}`}
                    </TableCell>
                    <TableCell className="text-sm text-gray-600">
                      {age === null
                        ? "—"
                        : `${age} ${age === 1 ? "day" : "days"}`}
                      {age !== null && age >= DAY_8_THRESHOLD_DAYS ? (
                        <p className="mt-0.5 text-xs text-amber-700">
                          day-8 check due
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        {mailbox.status === "paused" ? (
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

      {mailboxes.length > 0 ? (
        <p className="text-xs text-gray-500">
          Reconnect a paused mailbox to refresh its Google token.{" "}
          <Link href="/settings/defaults" className="underline underline-offset-2">
            Edit defaults
          </Link>
        </p>
      ) : null}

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
    </div>
  );
}
