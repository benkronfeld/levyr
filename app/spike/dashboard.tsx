"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { MailboxPublic, SpikeSend, SpikeSendStatus } from "@/lib/gmail/types";

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center rounded bg-[#229DC8] px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-[#1b87ae] disabled:cursor-not-allowed disabled:opacity-50";

const SECONDARY_BUTTON =
  "inline-flex items-center justify-center rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-black transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50";

const INPUT_CLASS =
  "w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-[#229DC8] focus:outline-none focus:ring-1 focus:ring-[#229DC8] disabled:opacity-60";

const DEFAULT_BODY = `Hi,

This is a test message from the Gatherer M0 Gmail spike. If this arrived in your inbox, the Gmail API send path works.

— Ben`;

type RequestKind = "check" | "token";

interface CheckMessageRow {
  id: string | null;
  threadId: string | null;
  kind: string;
  sender: string | null;
  subject: string | null;
  snippet: string | null;
  matchedSpikeId: string | null;
  matchedTo: string | null;
}

interface TokenStatusRow {
  refreshOk: boolean;
  ageDays: number | null;
  expiresAt: string | null;
  error: string | null;
}

interface SendOutcome {
  persisted: boolean;
  spikeSendId: string | null;
  gmailMessageId: string | null;
  threadId: string | null;
  rfc822MessageId: string | null;
}

type SendResult =
  | { kind: "success"; outcome: SendOutcome }
  | { kind: "sent-not-persisted"; outcome: SendOutcome }
  | { kind: "ambiguous"; message: string; rfc822MessageId: string | null }
  | { kind: "error"; message: string };

interface DashboardProps {
  mailboxes: MailboxPublic[];
  sends: SpikeSend[];
  /** Server render timestamp (ms). Kept as a prop so render stays pure. */
  referenceNow: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(source: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return null;
}

function readClassification(row: Record<string, unknown>): Record<string, unknown> | null {
  return isRecord(row.classification) ? row.classification : null;
}

function normalizeKind(row: Record<string, unknown>): string {
  const direct = readString(row, "kind");
  if (direct) return direct;
  const classification = readClassification(row);
  return classification ? readString(classification, "kind") ?? "unknown" : "unknown";
}

function normalizeSender(row: Record<string, unknown>): string | null {
  const direct = readString(row, "sender", "senderEmail", "sender_email", "from");
  if (direct) return direct;
  const classification = readClassification(row);
  return classification
    ? readString(classification, "senderEmail", "sender_email", "sender")
    : null;
}

function normalizeCheckMessages(payload: unknown): CheckMessageRow[] {
  let raw: unknown[] = [];

  if (Array.isArray(payload)) {
    raw = payload;
  } else if (isRecord(payload)) {
    for (const key of ["messages", "results", "items"]) {
      const value = payload[key];
      if (Array.isArray(value)) {
        raw = value;
        break;
      }
    }
  }

  return raw.filter(isRecord).map((row) => {
    const headers = isRecord(row.headers) ? row.headers : null;
    const match =
      (isRecord(row.match) ? row.match : null) ??
      (isRecord(row.matched) ? row.matched : null) ??
      (isRecord(row.spike) ? row.spike : null);

    return {
      id: readString(row, "id", "message_id", "gmail_message_id"),
      threadId: readString(row, "threadId", "thread_id"),
      kind: normalizeKind(row),
      sender: normalizeSender(row),
      subject:
        readString(row, "subject") ?? (headers ? readString(headers, "subject") : null),
      snippet: readString(row, "snippet"),
      matchedSpikeId:
        readString(
          row,
          "matchedSpikeId",
          "matched_spike_id",
          "matched_spike_send_id",
          "spike_id",
          "spike_send_id",
          "matched_id",
        ) ??
        (match ? readString(match, "spike_send_id", "spikeSendId", "id") : null),
      matchedTo:
        readString(row, "matchedTo", "matched_to", "matched_email", "to_email", "toEmail") ??
        (match ? readString(match, "to_email", "toEmail", "to") : null),
    };
  });
}

function normalizeTokenStatus(payload: unknown): TokenStatusRow {
  const record = isRecord(payload) ? payload : {};
  const rawAge = record.age_days ?? record.ageDays;

  let ageDays: number | null = null;
  if (typeof rawAge === "number" && Number.isFinite(rawAge)) {
    ageDays = rawAge;
  } else if (typeof rawAge === "string" && rawAge.trim() !== "") {
    const parsed = Number(rawAge);
    if (Number.isFinite(parsed)) ageDays = parsed;
  }

  return {
    refreshOk: record.refresh_ok === true || record.refreshOk === true,
    ageDays,
    expiresAt: readString(record, "expires_at", "expiresAt"),
    error: readString(record, "error", "message"),
  };
}

function normalizeSendOutcome(payload: unknown): SendOutcome {
  const record = isRecord(payload) ? payload : {};
  const nested =
    (isRecord(record.spike_send) ? record.spike_send : null) ??
    (isRecord(record.send) ? record.send : null);
  const body = nested ?? record;

  return {
    persisted: record.persisted !== false && body.persisted !== false,
    spikeSendId:
      readString(body, "spike_send_id", "spikeSendId", "id") ??
      readString(record, "spike_send_id", "spikeSendId", "id"),
    gmailMessageId: readString(body, "gmail_message_id", "gmailMessageId"),
    threadId: readString(body, "thread_id", "threadId"),
    rfc822MessageId: readString(body, "rfc822_message_id", "rfc822MessageId"),
  };
}

function extractError(payload: unknown): string | null {
  return isRecord(payload) ? readString(payload, "error", "message") : null;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function withHttpStatus(message: string, status: number): string {
  return `${message} (HTTP ${status})`;
}

function ageInDays(iso: string, now: number): number | null {
  const timestamp = Date.parse(iso);
  if (!Number.isFinite(timestamp)) return null;
  return Math.max(0, (now - timestamp) / 86_400_000);
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const timestamp = Date.parse(iso);
  if (!Number.isFinite(timestamp)) return iso;
  return `${new Date(timestamp).toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

function shortId(id: string | null): string {
  if (!id) return "—";
  return id.length > 12 ? `${id.slice(0, 12)}…` : id;
}

function mailboxBadgeClass(status: MailboxPublic["status"]): string {
  const base =
    "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium capitalize";
  if (status === "active") return `${base} border-emerald-300 bg-emerald-50 text-emerald-800`;
  if (status === "paused") return `${base} border-amber-300 bg-amber-50 text-amber-900`;
  return `${base} border-gray-300 bg-gray-100 text-gray-700`;
}

function sendStatusBadgeClass(status: SpikeSendStatus): string {
  const base =
    "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium capitalize";
  if (status === "sent") return `${base} border-emerald-300 bg-emerald-50 text-emerald-800`;
  if (status === "sending") return `${base} border-amber-300 bg-amber-50 text-amber-900`;
  return `${base} border-red-300 bg-red-50 text-red-800`;
}

function kindBadgeClass(kind: string): string {
  const base =
    "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize";
  switch (kind) {
    case "reply":
      return `${base} border-emerald-300 bg-emerald-50 text-emerald-800`;
    case "bounce":
      return `${base} border-red-300 bg-red-50 text-red-800`;
    case "unsubscribe":
      return `${base} border-amber-300 bg-amber-50 text-amber-900`;
    default:
      return `${base} border-gray-300 bg-white text-gray-700`;
  }
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-gray-200 p-3">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function IdList({ outcome }: { outcome: SendOutcome }) {
  const items: [string, string | null][] = [
    ["Spike send id", outcome.spikeSendId],
    ["Gmail message id", outcome.gmailMessageId],
    ["Thread id", outcome.threadId],
    ["RFC 822 Message-ID", outcome.rfc822MessageId],
  ];
  const present = items.filter(([, value]) => value !== null);

  if (present.length === 0) return null;

  return (
    <dl className="mt-2 space-y-1 font-mono text-xs">
      {present.map(([label, value]) => (
        <div key={label} className="flex flex-wrap gap-1">
          <dt className="text-gray-600">{label}:</dt>
          <dd className="break-all">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type EvidenceStatus = "verified" | "pending" | "manual" | "failed";

function EvidenceItem({
  index,
  title,
  status,
  evidence,
  instruction,
}: {
  index: number;
  title: string;
  status: EvidenceStatus;
  evidence: string;
  instruction: string;
}) {
  const badge =
    status === "verified"
      ? { label: "Verified", className: "border-emerald-300 bg-emerald-50 text-emerald-800" }
      : status === "manual"
        ? { label: "Check manually", className: "border-amber-300 bg-amber-50 text-amber-900" }
        : status === "failed"
          ? { label: "Mismatch", className: "border-red-300 bg-red-50 text-red-800" }
          : { label: "Not yet", className: "border-gray-300 bg-white text-gray-600" };

  return (
    <li className="rounded-lg border border-gray-200 p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#229DC8] text-xs font-semibold text-white">
          {index}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium">{title}</h3>
            <span
              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
            >
              {badge.label}
            </span>
          </div>
          <p className="mt-2 text-sm">{evidence}</p>
          <p className="mt-1 text-xs text-gray-600">{instruction}</p>
        </div>
      </div>
    </li>
  );
}

export function Dashboard({ mailboxes, sends, referenceNow }: DashboardProps) {
  const router = useRouter();

  // The data is collected automatically every five minutes; keep the page in
  // sync without asking the user to reload.
  useEffect(() => {
    const interval = window.setInterval(() => router.refresh(), 60_000);

    const refreshOnFocus = () => router.refresh();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };

    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [router]);

  const [busy, setBusy] = useState<Record<string, RequestKind | undefined>>({});
  const [checkResults, setCheckResults] = useState<
    Record<string, CheckMessageRow[] | undefined>
  >({});
  const [checkErrors, setCheckErrors] = useState<Record<string, string | null>>({});
  const [checkNotes, setCheckNotes] = useState<Record<string, string | null>>({});
  const [tokenResults, setTokenResults] = useState<
    Record<string, TokenStatusRow | null | undefined>
  >({});
  const [tokenErrors, setTokenErrors] = useState<Record<string, string | null>>({});

  const [formMailboxId, setFormMailboxId] = useState("");
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("Gatherer M0 test email");
  const [body, setBody] = useState(DEFAULT_BODY);
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<SendResult | null>(null);
  const [resendAcknowledged, setResendAcknowledged] = useState(false);

  const activeMailboxes = useMemo(
    () => mailboxes.filter((mailbox) => mailbox.status === "active"),
    [mailboxes],
  );
  const mailboxById = useMemo(
    () => new Map(mailboxes.map((mailbox) => [mailbox.id, mailbox.address])),
    [mailboxes],
  );

  const selectedMailboxId = activeMailboxes.some(
    (mailbox) => mailbox.id === formMailboxId,
  )
    ? formMailboxId
    : activeMailboxes[0]?.id ?? "";

  const now = referenceNow;
  const oldestAge = mailboxes.reduce<number | null>((oldest, mailbox) => {
    const age = ageInDays(mailbox.token_issued_at, now);
    if (age === null) return oldest;
    if (oldest === null || age > oldest) return age;
    return oldest;
  }, null);

  const replyCount = sends.filter((send) => send.reply_detected_at !== null).length;
  const bounceCount = sends.filter((send) => send.bounce_detected_at !== null).length;
  const sentSends = sends.filter((send) => send.status === "sent");
  const repliedSends = sends.filter((send) => send.reply_detected_at !== null);
  const matchingReplies = repliedSends.filter(
    (send) =>
      send.thread_id !== null &&
      send.reply_thread_id !== null &&
      send.reply_thread_id === send.thread_id,
  );
  const bouncedSends = sends.filter((send) => send.bounce_detected_at !== null);

  async function checkHistory(mailboxId: string) {
    setBusy((previous) => ({ ...previous, [mailboxId]: "check" }));
    setCheckErrors((previous) => ({ ...previous, [mailboxId]: null }));
    setCheckNotes((previous) => ({ ...previous, [mailboxId]: null }));

    try {
      const response = await fetch(
        `/api/spike/check?mailbox_id=${encodeURIComponent(mailboxId)}`,
        { cache: "no-store" },
      );
      const payload = await readJson(response);

      if (!response.ok) {
        setCheckErrors((previous) => ({
          ...previous,
          [mailboxId]: withHttpStatus(
            extractError(payload) ?? "History check failed",
            response.status,
          ),
        }));
        return;
      }

      const record = isRecord(payload) ? payload : {};
      const notes: string[] = [];
      if (record.expired === true) {
        notes.push("The history cursor had expired; recent messages were swept instead.");
      }
      if (record.truncated === true) {
        notes.push(
          record.expired === true
            ? "The expired-cursor sweep hit its message cap; the cursor was not advanced, so the next check retries the sweep."
            : "Only part of the new-mail backlog was inspected; the cursor advanced to the last processed message, so the next poll or Check now continues from there.",
        );
      }

      setCheckNotes((previous) => ({
        ...previous,
        [mailboxId]: notes.length > 0 ? notes.join(" ") : null,
      }));
      setCheckResults((previous) => ({
        ...previous,
        [mailboxId]: normalizeCheckMessages(payload),
      }));
    } catch {
      setCheckErrors((previous) => ({
        ...previous,
        [mailboxId]: "History check failed: network error",
      }));
    } finally {
      setBusy((previous) => ({ ...previous, [mailboxId]: undefined }));
    }
  }

  async function testRefreshToken(mailboxId: string) {
    setBusy((previous) => ({ ...previous, [mailboxId]: "token" }));
    setTokenErrors((previous) => ({ ...previous, [mailboxId]: null }));

    try {
      const response = await fetch("/api/spike/token-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mailbox_id: mailboxId }),
        cache: "no-store",
      });
      const payload = await readJson(response);

      if (!response.ok) {
        setTokenResults((previous) => ({ ...previous, [mailboxId]: null }));
        setTokenErrors((previous) => ({
          ...previous,
          [mailboxId]: withHttpStatus(
            extractError(payload) ?? "Token check failed",
            response.status,
          ),
        }));
        return;
      }

      setTokenResults((previous) => ({
        ...previous,
        [mailboxId]: normalizeTokenStatus(payload),
      }));
    } catch {
      setTokenErrors((previous) => ({
        ...previous,
        [mailboxId]: "Token check failed: network error",
      }));
    } finally {
      setBusy((previous) => ({ ...previous, [mailboxId]: undefined }));
    }
  }

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    if (sendResult?.kind === "ambiguous" && !resendAcknowledged) {
      return;
    }

    if (!selectedMailboxId) {
      setSendResult({ kind: "error", message: "Select an active mailbox first." });
      return;
    }

    setSending(true);
    setSendResult(null);
    setResendAcknowledged(false);

    try {
      const response = await fetch("/api/spike/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mailbox_id: selectedMailboxId,
          to,
          subject,
          body,
        }),
        cache: "no-store",
      });
      const payload = await readJson(response);
      const outcome = normalizeSendOutcome(payload);

      if (isRecord(payload) && payload.ambiguous === true) {
        setSendResult({
          kind: "ambiguous",
          message:
            readString(payload, "guidance", "message") ??
            "The send status is unknown. Check Gmail Sent before sending again.",
          rfc822MessageId: readString(payload, "rfc822_message_id", "rfc822MessageId"),
        });
        return;
      }

      if (!response.ok) {
        const structured =
          isRecord(payload) &&
          (typeof payload.error === "string" || typeof payload.message === "string");

        if (!structured) {
          // A gateway page, timeout, or aborted connection is not proof that
          // the send failed. Gmail may have accepted it before the response
          // was lost, so never present this as a definite failure.
          setSendResult({
            kind: "ambiguous",
            message: `The server did not return a usable response (HTTP ${response.status}). The message may have been sent.`,
            rfc822MessageId: null,
          });
          return;
        }
      }

      if (!outcome.persisted) {
        setSendResult({ kind: "sent-not-persisted", outcome });
        return;
      }

      if (response.ok) {
        setSendResult({ kind: "success", outcome });
        setTo("");
        router.refresh();
        return;
      }

      setSendResult({
        kind: "error",
        message: withHttpStatus(extractError(payload) ?? "Send failed", response.status),
      });
    } catch {
      setSendResult({
        kind: "ambiguous",
        message:
          "The connection was lost before the server responded. The message may have been sent.",
        rfc822MessageId: null,
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">Spike status</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Mailboxes connected" value={mailboxes.length} />
              <Stat label="Sends recorded (last 25)" value={sends.length} />
              <Stat label="Replies detected" value={replyCount} />
              <Stat label="Bounces detected" value={bounceCount} />
            </dl>
            <p className="mt-3 text-xs text-gray-600">
              Oldest refresh token age:{" "}
              <span className="font-medium text-black">
                {oldestAge === null ? "no token yet" : `${oldestAge.toFixed(1)} days`}
              </span>
              .
            </p>
            <p className="mt-2 rounded border border-[#229DC8]/30 bg-[#229DC8]/5 px-2 py-1 text-xs text-gray-700">
              Replies and bounces are polled automatically every 5 minutes by
              Supabase (<span className="font-mono">/api/cron/poll</span>). This page
              refreshes itself every minute, so there is nothing to click;{" "}
              <span className="font-medium">Check now</span> is only for an immediate
              answer.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={SECONDARY_BUTTON}
          >
            Reload
          </button>
        </div>
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Mailboxes</h2>
            <p className="mt-1 text-sm text-gray-600">
              OAuth connects Gmail. Reconnect a paused mailbox to refresh its token.
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- OAuth redirect needs a full document navigation */}
          <a href="/api/mailboxes/connect" className={PRIMARY_BUTTON}>
            Connect a mailbox
          </a>
        </div>

        {mailboxes.length === 0 ? (
          <p className="mt-4 text-sm text-gray-600">No mailboxes connected yet.</p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {mailboxes.map((mailbox) => {
              const busyKind = busy[mailbox.id];
              const disabled = busyKind !== undefined;
              const rows = checkResults[mailbox.id];
              const tokenRow = tokenResults[mailbox.id];
              const age = ageInDays(mailbox.token_issued_at, now);

              return (
                <article
                  key={mailbox.id}
                  className="rounded-lg border border-gray-200 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="break-all text-sm font-medium">{mailbox.address}</p>
                    <span className={mailboxBadgeClass(mailbox.status)}>
                      {mailbox.status}
                    </span>
                  </div>

                  <dl className="mt-2 space-y-1 text-xs text-gray-600">
                    <div className="flex flex-wrap gap-1">
                      <dt>History id:</dt>
                      <dd
                        className="font-mono"
                        title={mailbox.history_id ?? "not set"}
                      >
                        {shortId(mailbox.history_id)}
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <dt>Token issued:</dt>
                      <dd>
                        {formatDate(mailbox.token_issued_at)} (
                        {age === null ? "unknown age" : `${age.toFixed(1)} days`})
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {mailbox.status === "paused" ? (
                      <a
                        href={`/api/mailboxes/connect?login_hint=${encodeURIComponent(mailbox.address)}`}
                        className={PRIMARY_BUTTON}
                      >
                        Reconnect
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void checkHistory(mailbox.id)}
                      disabled={disabled}
                      className={SECONDARY_BUTTON}
                    >
                      {busyKind === "check" ? "Checking…" : "Check now"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void testRefreshToken(mailbox.id)}
                      disabled={disabled}
                      className={SECONDARY_BUTTON}
                    >
                      {busyKind === "token" ? "Testing…" : "Test refresh token"}
                    </button>
                  </div>

                  {checkErrors[mailbox.id] ? (
                    <p role="alert" className="mt-2 text-xs text-red-700">
                      {checkErrors[mailbox.id]}
                    </p>
                  ) : null}

                  {checkNotes[mailbox.id] ? (
                    <p className="mt-2 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900">
                      {checkNotes[mailbox.id]}
                    </p>
                  ) : null}

                  {tokenErrors[mailbox.id] ? (
                    <p role="alert" className="mt-2 text-xs text-red-700">
                      {tokenErrors[mailbox.id]}
                    </p>
                  ) : null}

                  {tokenRow ? (
                    <p
                      className={
                        tokenRow.refreshOk
                          ? "mt-2 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs text-emerald-900"
                          : "mt-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-900"
                      }
                    >
                      {tokenRow.refreshOk ? "Refresh OK" : "Refresh failed"}
                      {tokenRow.ageDays !== null
                        ? ` · token ${tokenRow.ageDays.toFixed(1)} days old`
                        : ""}
                      {tokenRow.expiresAt
                        ? ` · access token expires ${formatDate(tokenRow.expiresAt)}`
                        : ""}
                      {!tokenRow.refreshOk && tokenRow.error
                        ? ` · ${tokenRow.error}`
                        : ""}
                    </p>
                  ) : null}

                  {rows !== undefined ? (
                    <div className="mt-3">
                      <p className="text-xs font-medium text-gray-700">Latest check</p>
                      {rows.length === 0 ? (
                        <p className="mt-1 text-xs text-gray-600">
                          No new messages since the last check.
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-2">
                          {rows.map((row, index) => (
                            <li
                              key={row.id ?? `${mailbox.id}-${index}`}
                              className="rounded border border-gray-100 bg-gray-50 p-2 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={kindBadgeClass(row.kind)}>
                                  {row.kind}
                                </span>
                                <span className="font-medium">
                                  {row.sender ?? "unknown sender"}
                                </span>
                              </div>
                              {row.subject ? (
                                <p className="mt-1 font-medium">{row.subject}</p>
                              ) : null}
                              {row.snippet ? (
                                <p className="mt-1 text-gray-600">{row.snippet}</p>
                              ) : null}
                              <p className="mt-1 text-gray-500">
                                thread{" "}
                                {row.threadId ? (
                                  <span className="font-mono" title={row.threadId}>
                                    {shortId(row.threadId)}
                                  </span>
                                ) : (
                                  "—"
                                )}
                                {" · matched "}
                                {row.matchedSpikeId ? (
                                  <span
                                    className="font-mono"
                                    title={row.matchedSpikeId}
                                  >
                                    {shortId(row.matchedSpikeId)}
                                  </span>
                                ) : (
                                  "—"
                                )}
                                {row.matchedTo ? <span> to {row.matchedTo}</span> : null}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
        <h2 className="text-base font-semibold">Send test email</h2>
        <p className="mt-1 text-sm text-gray-600">
          Sends through the Gmail API from the selected mailbox and records the send in
          the spike table first.
        </p>

        {activeMailboxes.length === 0 ? (
          <p className="mt-4 text-sm text-gray-600">
            Connect an active mailbox before sending a test.
          </p>
        ) : (
          <form className="mt-4 space-y-3" onSubmit={handleSend}>
            <div>
              <label
                htmlFor="send-mailbox"
                className="block text-xs font-medium text-gray-700"
              >
                From
              </label>
              <select
                id="send-mailbox"
                className={`${INPUT_CLASS} mt-1`}
                value={selectedMailboxId}
                onChange={(event) => setFormMailboxId(event.target.value)}
                disabled={sending}
              >
                {activeMailboxes.map((mailbox) => (
                  <option key={mailbox.id} value={mailbox.id}>
                    {mailbox.address}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="send-to"
                className="block text-xs font-medium text-gray-700"
              >
                To
              </label>
              <input
                id="send-to"
                type="email"
                required
                maxLength={320}
                placeholder="you@example.com"
                value={to}
                onChange={(event) => setTo(event.target.value)}
                disabled={sending}
                className={`${INPUT_CLASS} mt-1`}
              />
            </div>

            <div>
              <label
                htmlFor="send-subject"
                className="block text-xs font-medium text-gray-700"
              >
                Subject
              </label>
              <input
                id="send-subject"
                type="text"
                required
                maxLength={200}
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                disabled={sending}
                className={`${INPUT_CLASS} mt-1`}
              />
            </div>

            <div>
              <label
                htmlFor="send-body"
                className="block text-xs font-medium text-gray-700"
              >
                Body
              </label>
              <textarea
                id="send-body"
                required
                rows={5}
                maxLength={20000}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                disabled={sending}
                className={`${INPUT_CLASS} mt-1`}
              />
            </div>

            {sendResult?.kind === "ambiguous" ? (
              <label className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <input
                  type="checkbox"
                  checked={resendAcknowledged}
                  onChange={(event) => setResendAcknowledged(event.target.checked)}
                  disabled={sending}
                  className="mt-0.5"
                />
                <span>
                  I checked Gmail Sent and this message is not there. Send again only
                  after confirming it was not delivered.
                </span>
              </label>
            ) : null}

            <button
              type="submit"
              disabled={
                sending || (sendResult?.kind === "ambiguous" && !resendAcknowledged)
              }
              className={PRIMARY_BUTTON}
            >
              {sending ? "Sending…" : "Send test email"}
            </button>
          </form>
        )}

        {sendResult ? (
          <div className="mt-4">
            {sendResult.kind === "success" ? (
              <div className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
                <p className="font-medium">Test email sent.</p>
                <IdList outcome={sendResult.outcome} />
              </div>
            ) : sendResult.kind === "sent-not-persisted" ? (
              <div className="rounded border-2 border-red-400 bg-red-50 p-3 text-sm text-red-900">
                <p className="font-semibold">
                  The email WAS sent, but the spike record was not saved.
                </p>
                <p className="mt-1">
                  Do not resend automatically. Check Gmail and the Recent sends table,
                  then reload.
                </p>
                <IdList outcome={sendResult.outcome} />
              </div>
            ) : sendResult.kind === "ambiguous" ? (
              <div className="rounded border-2 border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-semibold">Send status unknown.</p>
                <p className="mt-1">{sendResult.message}</p>
                {sendResult.rfc822MessageId ? (
                  <p className="mt-1 break-all text-xs">
                    RFC 822 Message-ID: {sendResult.rfc822MessageId}
                  </p>
                ) : null}
                <p className="mt-1">
                  Do not resend automatically. Check Gmail Sent (and Recent sends after a
                  reload) before deciding to send again.
                </p>
              </div>
            ) : (
              <p
                role="alert"
                className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900"
              >
                {sendResult.message}
              </p>
            )}
          </div>
        ) : null}
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
        <h2 className="text-base font-semibold">Recent sends</h2>
        <p className="mt-1 text-sm text-gray-600">
          Newest 25 spike emails. Automatic polling updates replies and bounces
          every 5 minutes; reload to see the latest.
        </p>

        {sends.length === 0 ? (
          <p className="mt-4 text-sm text-gray-600">No sends recorded yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                  <th className="whitespace-nowrap px-2 py-2 font-medium">Created</th>
                  <th className="whitespace-nowrap px-2 py-2 font-medium">From</th>
                  <th className="whitespace-nowrap px-2 py-2 font-medium">To</th>
                  <th className="whitespace-nowrap px-2 py-2 font-medium">Subject</th>
                  <th className="whitespace-nowrap px-2 py-2 font-medium">Status</th>
                  <th className="whitespace-nowrap px-2 py-2 font-medium">Thread</th>
                  <th className="whitespace-nowrap px-2 py-2 font-medium">Reply</th>
                  <th className="whitespace-nowrap px-2 py-2 font-medium">Bounce</th>
                </tr>
              </thead>
              <tbody>
                {sends.map((send) => (
                  <tr key={send.id} className="border-b border-gray-100 align-top">
                    <td className="whitespace-nowrap px-2 py-2 text-xs text-gray-600">
                      {formatDate(send.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      {mailboxById.get(send.mailbox_id) ?? "unknown"}
                    </td>
                    <td className="px-2 py-2">{send.to_email}</td>
                    <td className="max-w-xs px-2 py-2">{send.subject}</td>
                    <td className="px-2 py-2">
                      <span className={sendStatusBadgeClass(send.status)}>
                        {send.status}
                      </span>
                    </td>
                    <td
                      className="whitespace-nowrap px-2 py-2 font-mono text-xs"
                      title={send.thread_id ?? "not set"}
                    >
                      {shortId(send.thread_id)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-xs">
                      {send.reply_detected_at ? formatDate(send.reply_detected_at) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-xs">
                      {send.bounce_detected_at ? formatDate(send.bounce_detected_at) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
        <h2 className="text-base font-semibold">M0 evidence</h2>
        <p className="mt-1 text-sm text-gray-600">
          Five checks from the spec. Evidence comes from the rows currently loaded;
          reload after each action.
        </p>

        <ol className="mt-4 space-y-3">
          <EvidenceItem
            index={1}
            title="Both mailboxes complete OAuth"
            status={activeMailboxes.length >= 2 ? "verified" : "pending"}
            evidence={
              mailboxes.length === 0
                ? "No mailboxes connected."
                : `${activeMailboxes.length} active of ${mailboxes.length} connected: ${mailboxes
                    .map((mailbox) => `${mailbox.address} (${mailbox.status})`)
                    .join(", ")}.`
            }
            instruction="Connect personal Gmail and Lehigh Workspace from the Mailboxes section. Both need a stored refresh token."
          />

          <EvidenceItem
            index={2}
            title="A test email arrives in a real inbox (not spam)"
            status={sentSends.length > 0 ? "manual" : "pending"}
            evidence={
              sentSends.length === 0
                ? "No sends recorded as sent yet."
                : `${sentSends.length} send(s) recorded as sent.`
            }
            instruction="Send a test email above to a real recipient (use the dedicated test address, not one of the connected mailboxes — mail from our own addresses is ignored as `own`), then confirm it is in the inbox, not spam."
          />

          <EvidenceItem
            index={3}
            title="A reply appears via history.list with the correct thread ID"
            status={
              repliedSends.length > 0
                ? matchingReplies.length === repliedSends.length
                  ? "verified"
                  : "failed"
                : "pending"
            }
            evidence={
              repliedSends.length === 0
                ? "No replies detected yet."
                : `${repliedSends.length} reply(s) detected; ${matchingReplies.length} with reply_thread_id equal to the sent thread_id.`
            }
            instruction="Reply from the non-connected test account. The automatic poll picks it up within ~5 minutes; reload, or use Check now to confirm immediately. The reply must keep the same threadId as the send. Replies from a connected mailbox are classified `own` and ignored by design."
          />

          <EvidenceItem
            index={4}
            title="A bad address produces a detectable mailer-daemon"
            status={bouncedSends.length > 0 ? "verified" : "pending"}
            evidence={
              bouncedSends.length === 0
                ? "No bounces detected yet."
                : `${bouncedSends.length} bounce(s) detected.`
            }
            instruction="Send to a deliberately invalid address. The automatic poll records the bounce within ~5 minutes; reload, or use Check now. The mailer-daemon message often arrives in a separate thread."
          />

          <EvidenceItem
            index={5}
            title="OAuth consent is in production and the refresh token survives 7 days"
            status={
              oldestAge === null ? "pending" : oldestAge >= 7 ? "verified" : "manual"
            }
            evidence={
              oldestAge === null
                ? "No refresh token stored yet."
                : `Oldest token is ${oldestAge.toFixed(1)} days old.`
            }
            instruction={
              oldestAge !== null && oldestAge >= 7
                ? "Token has passed 7 days. Re-test on day 8 to confirm it still refreshes."
                : "Set the Google consent screen to “In production”, then re-test on day 8."
            }
          />
        </ol>
      </section>
    </div>
  );
}
