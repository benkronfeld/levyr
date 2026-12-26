"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { MailboxStatusBadge } from "@/components/settings/status-badge";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import type { RecoveryRequest } from "@/lib/health/recovery-schema";
import { JOB_THRESHOLDS_MS } from "@/lib/health/thresholds";
import type {
  AppError,
  CronRun,
  HealthReport,
  JobName,
  JobState,
  JobStatus,
  QueueRecord,
  QueueRecordKind,
} from "@/lib/health/types";
import { cn } from "@/lib/utils";

const RUNBOOK = "Core Documentation/docs/reference/reliability.md";

const JOB_LABEL: Record<JobName, string> = {
  tick: "Sending",
  poll: "Reply checking",
};

const STATE_BADGE: Record<JobState, { label: string; className: string }> = {
  ok: { label: "Running", className: "bg-brand text-black" },
  warning: { label: "Late", className: "bg-amber-200 text-black" },
  alert: { label: "Stopped", className: "bg-destructive text-white" },
  never: { label: "No runs yet", className: "bg-muted text-foreground" },
};

const KIND_LABEL: Record<QueueRecordKind, string> = {
  overdue: "Overdue",
  stuck_sending: "Stuck sending",
  after_send_pending: "Follow-up not scheduled",
  failed: "Failed",
  stopped: "Stopped",
};

type RecordAction = NonNullable<QueueRecord["action"]>;

const ACTION_LABEL: Record<RecordAction, string> = {
  reconcile_message: "Check Gmail",
  requeue_message: "Requeue",
  reactivate_enrollment: "Reactivate",
};

/** Actions that can lead to another email, so they ask first. */
const CONFIRM: Partial<
  Record<RecordAction, { title: string; description: string }>
> = {
  requeue_message: {
    title: "Requeue this email?",
    description:
      "Gmail is checked first. If the email was already sent, it is not sent again. Otherwise it goes back in the queue and sends on the normal schedule.",
  },
  reactivate_enrollment: {
    title: "Reactivate this contact?",
    description:
      "Their remaining emails in this signal can send again on the normal schedule. It is refused if they replied, bounced or are active elsewhere.",
  },
};

interface Note {
  key: string;
  text: string;
}

function formatWhen(value: string | null, timeZone: string): string {
  if (value === null) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

function formatDuration(run: CronRun): string {
  if (run.finishedAt === null) return "not finished";
  const ms = Date.parse(run.finishedAt) - Date.parse(run.startedAt);
  if (!Number.isFinite(ms) || ms < 0) return "unknown";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

function words(value: string): string {
  return value.replace(/_/g, " ");
}

function formatCounters(counters: Record<string, number>): string {
  return Object.entries(counters)
    .map(([name, value]) => `${words(name)}: ${value}`)
    .join(", ");
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-sm font-medium text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function OpenLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="rounded text-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      Open
    </Link>
  );
}

function NoteLine({ note, noteKey }: { note: Note | null; noteKey: string }) {
  if (note?.key !== noteKey) return null;
  return (
    <p role="status" className="basis-full text-sm text-foreground">
      {note.text}
    </p>
  );
}

function Job({ status, timeZone }: { status: JobStatus; timeZone: string }) {
  const badge = STATE_BADGE[status.state];
  const { warn, alert } = JOB_THRESHOLDS_MS[status.job];
  const { lastSuccess, lastFailure } = status;

  return (
    <li className="flex flex-col gap-1 py-3 text-sm text-muted-foreground">
      <p className="flex items-center gap-2">
        <span className="font-medium text-foreground">
          {JOB_LABEL[status.job]}
        </span>
        <span
          className={cn(
            "rounded-sm px-2 py-0.5 text-xs font-medium",
            badge.className,
          )}
        >
          {badge.label}
        </span>
      </p>
      {status.state === "warning" || status.state === "alert" ? (
        <p className="text-amber-300">
          The last successful run is too old. Check the scheduled job in
          Supabase.
        </p>
      ) : null}
      <p>
        Last success:{" "}
        {lastSuccess
          ? `${formatWhen(lastSuccess.startedAt, timeZone)}, took ${formatDuration(lastSuccess)}`
          : "Never"}
      </p>
      {lastSuccess && Object.keys(lastSuccess.counters).length > 0 ? (
        <p>{formatCounters(lastSuccess.counters)}</p>
      ) : null}
      <p>
        Last failure:{" "}
        {lastFailure
          ? `${formatWhen(lastFailure.startedAt, timeZone)}${lastFailure.errorCode ? `, ${words(lastFailure.errorCode)}` : ""}`
          : "None recorded"}
      </p>
      <p className="text-xs">
        Warning after {warn / 60_000} minutes without a success, alert after{" "}
        {alert / 60_000}.
      </p>
    </li>
  );
}

export function HealthWorkspace({
  report,
  connectionsDisabled = false,
}: {
  report: HealthReport;
  /** The public demo: reconnect is off. */
  connectionsDisabled?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [confirming, setConfirming] = useState<QueueRecord | null>(null);
  const { queue, timeZone } = report;

  async function send(
    key: string,
    url: string,
    method: "POST" | "PATCH",
    body: unknown,
  ) {
    setPending(key);
    setNote(null);
    try {
      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setNote({ key, text: friendlyApiErrorPayload(payload) });
        return;
      }
      const message = (payload as { message?: unknown } | null)?.message;
      if (typeof message === "string") setNote({ key, text: message });
      router.refresh();
    } catch {
      setNote({ key, text: "Something went wrong. Try again." });
    } finally {
      setPending(null);
      setConfirming(null);
    }
  }

  function recover(key: string, request: RecoveryRequest) {
    void send(key, "/api/health/recovery", "POST", request);
  }

  function runRecordAction(record: QueueRecord) {
    if (record.action === null) return;
    recover(`${record.kind}:${record.id}`, {
      action: record.action,
      id: record.id,
    });
  }

  function errorAction(error: AppError, action: "resolve" | "acknowledge") {
    void send(error.id, `/api/health/errors/${error.id}`, "PATCH", { action });
  }

  // A recovered record can leave the list, taking its note with it.
  const rowKeys = new Set([
    ...queue.records.map((record) => `${record.kind}:${record.id}`),
    ...report.errors.map((error) => error.id),
    "rerun_poll",
  ]);

  const counts: [string, number][] = [
    ["Due now", queue.dueNow],
    ["Overdue", queue.overdue],
    ["Stuck sending", queue.stuckSending],
    ["Follow-up not scheduled", queue.afterSendPending],
    ["Failed", queue.failed],
    ["Stopped", queue.stopped],
  ];

  const confirmCopy =
    confirming?.action != null ? CONFIRM[confirming.action] : undefined;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex min-h-[3.0625rem] items-center justify-between gap-3 border-b border-border pb-3">
        <h1 className="text-lg font-medium tracking-tight text-foreground">
          Health
        </h1>
        <Button
          type="button"
          size="sm"
          disabled={pending !== null}
          onClick={() => recover("rerun_poll", { action: "rerun_poll" })}
        >
          {pending === "rerun_poll" ? "Checking..." : "Re-run reply check"}
        </Button>
      </div>
      <NoteLine note={note} noteKey="rerun_poll" />
      {note !== null && !rowKeys.has(note.key) ? (
        <p role="status" className="text-sm text-foreground">
          {note.text}
        </p>
      ) : null}

      <Section id="health-jobs" title="Jobs">
        <ul className="divide-y divide-border">
          {report.jobs.map((status) => (
            <Job key={status.job} status={status} timeZone={timeZone} />
          ))}
        </ul>
      </Section>

      <Section id="health-queue" title="Queue">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {counts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-lg tabular-nums text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
        {queue.records.length === 0 ? (
          <Empty>Nothing needs attention.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {queue.records.map((record) => {
              const key = `${record.kind}:${record.id}`;
              return (
                <li key={key} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="text-foreground">
                      {record.contact}, {record.sequence}
                    </p>
                    <p className="text-muted-foreground">
                      {KIND_LABEL[record.kind]}
                      {record.since
                        ? ` since ${formatWhen(record.since, timeZone)}`
                        : ""}
                      {record.reason ? `. ${words(record.reason)}` : ""}
                    </p>
                  </div>
                  <OpenLink href={record.href} />
                  {record.action ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending !== null}
                      onClick={() => {
                        if (record.action && CONFIRM[record.action]) {
                          setConfirming(record);
                        } else {
                          runRecordAction(record);
                        }
                      }}
                    >
                      {pending === key
                        ? "Working..."
                        : ACTION_LABEL[record.action]}
                    </Button>
                  ) : null}
                  <NoteLine note={note} noteKey={key} />
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section id="health-errors" title="Errors">
        {report.errors.length === 0 ? (
          <Empty>No unresolved errors.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {report.errors.map((error) => (
              <li
                key={error.id}
                className="flex flex-wrap items-center gap-3 py-3"
              >
                <div className="min-w-0 flex-1 text-sm">
                  <p className="text-foreground">{error.message}</p>
                  <p className="break-words text-muted-foreground">
                    {error.scope}, {words(error.code)}. Seen {error.occurrences}{" "}
                    {error.occurrences === 1 ? "time" : "times"}, last{" "}
                    {formatWhen(error.lastSeenAt, timeZone)}, first{" "}
                    {formatWhen(error.firstSeenAt, timeZone)}.
                  </p>
                  {Object.keys(error.context).length > 0 ? (
                    <p className="break-all text-xs text-muted-foreground">
                      {Object.entries(error.context)
                        .map(([name, value]) => `${words(name)}: ${value}`)
                        .join(", ")}
                    </p>
                  ) : null}
                </div>
                {error.acknowledgedAt ? (
                  <span className="text-xs text-muted-foreground">
                    Acknowledged
                  </span>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pending !== null}
                    onClick={() => errorAction(error, "acknowledge")}
                  >
                    Acknowledge
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending !== null}
                  onClick={() => errorAction(error, "resolve")}
                >
                  Resolve
                </Button>
                <NoteLine note={note} noteKey={error.id} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="health-safety" title="Safety checks">
        {report.findings.length === 0 ? (
          <Empty>All checks passed.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {report.findings.map((finding) => (
              <li
                key={`${finding.code}:${finding.recordId}`}
                className="flex items-center gap-3 py-3"
              >
                <p className="min-w-0 flex-1 text-sm text-foreground">
                  {finding.title}
                </p>
                <OpenLink href={finding.href} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="health-mailboxes" title="Mailboxes">
        {report.mailboxes.length === 0 ? (
          <Empty>No mailboxes connected.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {report.mailboxes.map((mailbox) => (
              <li key={mailbox.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="flex flex-wrap items-center gap-2 text-foreground">
                    <span className="break-all">{mailbox.address}</span>
                    <MailboxStatusBadge status={mailbox.status} />
                  </p>
                  <p className="text-muted-foreground">
                    Token age:{" "}
                    {mailbox.tokenAgeDays === null
                      ? "unknown"
                      : `${mailbox.tokenAgeDays} ${mailbox.tokenAgeDays === 1 ? "day" : "days"}`}
                    . Last send: {formatWhen(mailbox.lastSentAt, timeZone)}.
                  </p>
                </div>
                {mailbox.status === "paused" && !connectionsDisabled ? (
                  <Button asChild variant="outline" size="sm">
                    <a
                      href={`/api/mailboxes/connect?login_hint=${encodeURIComponent(mailbox.address)}`}
                    >
                      Reconnect
                    </a>
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="health-backups" title="Backups">
        <p className="text-sm text-muted-foreground">
          The app cannot see your backups. Check them in the Supabase dashboard.
          Backup and restore steps are in the runbook: {RUNBOOK}
        </p>
      </Section>

      <p className="text-xs text-muted-foreground">
        Checked {formatWhen(report.generatedAt, timeZone)} ({timeZone}).
      </p>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
        title={confirmCopy?.title ?? ""}
        description={confirmCopy?.description ?? ""}
        confirmLabel={
          confirming?.action ? ACTION_LABEL[confirming.action] : "Confirm"
        }
        pending={pending !== null}
        onConfirm={() => {
          if (confirming) runRecordAction(confirming);
        }}
      />
    </div>
  );
}
