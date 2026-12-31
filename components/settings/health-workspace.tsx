"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { MailboxStatusBadge } from "@/components/settings/status-badge";
import { TwoDayChecks } from "@/components/settings/two-day-checks";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import type { RecoveryRequest } from "@/lib/health/recovery-schema";
import type {
  AppError,
  HealthReport,
  JobName,
  JobState,
  JobStatus,
  QueueRecord,
  QueueRecordKind,
} from "@/lib/health/types";
import type { TwoDayReport } from "@/lib/health/two-day/types";
import { cn } from "@/lib/utils";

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

function words(value: string): string {
  return value.replace(/_/g, " ");
}

/** One bordered block with a small heading. */
function Panel({
  id,
  title,
  className,
  children,
}: {
  id: string;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "flex flex-col rounded-lg border border-border",
        className,
      )}
    >
      <h2
        id={id}
        className="border-b border-border px-4 py-2 text-xs font-medium text-muted-foreground"
      >
        {title}
      </h2>
      {children}
    </section>
  );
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

/** One thing that needs attention: what, a short why, and its actions. */
function Item({
  title,
  detail,
  full,
  children,
}: {
  title: string;
  detail?: string;
  /** Shown on hover, for what does not fit on one line. */
  full?: string;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-2" title={full}>
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate text-foreground">{title}</p>
        {detail ? (
          <p className="truncate text-xs text-muted-foreground">{detail}</p>
        ) : null}
      </div>
      {children}
    </li>
  );
}

function Job({ status, timeZone }: { status: JobStatus; timeZone: string }) {
  const badge = STATE_BADGE[status.state];
  const { lastSuccess, lastFailure } = status;
  const late = status.state === "warning" || status.state === "alert";
  // An old failure that a later run got past is not worth showing.
  const failing =
    lastFailure !== null &&
    (lastSuccess === null || lastFailure.startedAt > lastSuccess.startedAt);

  return (
    <li className="flex items-center gap-3 px-4 py-2.5 text-sm">
      <span className="w-32 shrink-0 text-foreground">
        {JOB_LABEL[status.job]}
      </span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        {failing
          ? `Failed ${formatWhen(lastFailure.startedAt, timeZone)}`
          : `Last run ${formatWhen(lastSuccess?.startedAt ?? null, timeZone)}`}
        {late ? ". Check the scheduled job in Supabase." : ""}
      </span>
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
}

export function HealthWorkspace({
  report,
  twoDay,
  connectionsDisabled = false,
}: {
  report: HealthReport;
  /** Null when the two-day results could not be loaded. */
  twoDay: TwoDayReport | null;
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
    ["Unscheduled", queue.afterSendPending],
    ["Failed", queue.failed],
    ["Stopped", queue.stopped],
  ];

  const attention =
    queue.records.length + report.errors.length + report.findings.length;

  const confirmCopy =
    confirming?.action != null ? CONFIRM[confirming.action] : undefined;

  return (
    // Fills the window exactly; only a long attention list scrolls, inside itself.
    <div className="flex flex-col gap-[1.875rem] md:h-[calc(100dvh-5rem)]">
      <div className="flex min-h-[3.0625rem] shrink-0 items-center gap-3 border-b border-border pb-3">
        <h1 className="text-lg font-medium tracking-tight text-foreground">
          Health
        </h1>
        <span className="ml-auto text-xs text-muted-foreground">
          Checked {formatWhen(report.generatedAt, timeZone)}
        </span>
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

      <Panel id="health-system" title="System" className="shrink-0">
        <ul className="divide-y divide-border">
          {report.jobs.map((status) => (
            <Job key={status.job} status={status} timeZone={timeZone} />
          ))}
          {report.mailboxes.map((mailbox) => (
            <li
              key={mailbox.id}
              className="flex items-center gap-3 px-4 py-2.5 text-sm"
            >
              <span className="min-w-0 truncate text-foreground">
                {mailbox.address}
              </span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                Last send {formatWhen(mailbox.lastSentAt, timeZone)}
              </span>
              {mailbox.status === "paused" && !connectionsDisabled ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`/api/mailboxes/connect?login_hint=${encodeURIComponent(mailbox.address)}`}
                  >
                    Reconnect
                  </a>
                </Button>
              ) : null}
              <MailboxStatusBadge status={mailbox.status} />
            </li>
          ))}
        </ul>
      </Panel>

      <Panel id="health-queue" title="Queue" className="shrink-0">
        <dl className="grid grid-cols-3 gap-y-3 px-4 py-3 sm:grid-cols-6">
          {counts.map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-xl tabular-nums text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      {/* Attention and the two-day checks halve the height that is left. */}
      <div className="flex min-h-0 flex-col gap-[1.875rem] md:flex-1">
      <Panel
        id="health-attention"
        title={attention === 0 ? "Attention" : `Attention (${attention})`}
        className="min-h-28 md:flex-1"
      >
        {attention === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            Nothing needs attention.
          </p>
        ) : (
          <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
            {report.findings.map((finding) => (
              <Item
                key={`${finding.code}:${finding.recordId}`}
                title={finding.title}
              >
                <OpenLink href={finding.href} />
              </Item>
            ))}
            {queue.records.map((record) => {
              const key = `${record.kind}:${record.id}`;
              const detail = [
                KIND_LABEL[record.kind],
                record.since
                  ? `since ${formatWhen(record.since, timeZone)}`
                  : null,
                record.reason ? `(${words(record.reason)})` : null,
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <Item
                  key={key}
                  title={`${record.contact}, ${record.sequence}`}
                  detail={detail}
                >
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
                </Item>
              );
            })}
            {report.errors.map((error) => {
              const times = `${error.occurrences} ${error.occurrences === 1 ? "time" : "times"}`;
              const context = Object.entries(error.context)
                .map(([name, value]) => `${words(name)}: ${value}`)
                .join(", ");
              return (
                <Item
                  key={error.id}
                  title={error.message}
                  detail={`${times}, last ${formatWhen(error.lastSeenAt, timeZone)}`}
                  full={[
                    `${error.scope}, ${words(error.code)}`,
                    `First seen ${formatWhen(error.firstSeenAt, timeZone)}`,
                    context,
                  ]
                    .filter(Boolean)
                    .join("\n")}
                >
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
                </Item>
              );
            })}
          </ul>
        )}
      </Panel>
      <Panel
        id="health-two-day"
        title="Two-day checks"
        className="max-h-96 min-h-40 md:max-h-none md:flex-1"
      >
        <TwoDayChecks
          report={twoDay}
          formatWhen={(value) => formatWhen(value, timeZone)}
        />
      </Panel>
      </div>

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
