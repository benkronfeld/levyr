"use client";

import { LoadingWord } from "@/components/common/loading-word";
import { useState } from "react";
import { ChevronRightIcon } from "lucide-react";

import { ContactAvatar } from "@/components/common/contact-avatar";
import { EmailBody } from "@/components/common/email-body";
import { QueueStatusBadge } from "@/components/sequences/queue-status-badge";
import { stepLabel } from "@/components/sequences/wizard/wizard-utils";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import type {
  EngagementMessage,
  EngagementMessageStatus,
  SequenceContactRow,
} from "@/lib/engagement/types";
import {
  formatMessageDate,
  formatRelativeTime,
} from "@/lib/format/relative-time";
import type { QueueRow } from "@/lib/sequences/queue-types";
import { cn } from "@/lib/utils";

// Every status is outlined, never filled.
const REPLIED_BADGE = "border-emerald-400/60 text-emerald-300";
const OPENED_BADGE = "border-foreground/60 text-foreground";
const NONE_BADGE = "border-border text-muted-foreground";

const MESSAGE_BADGE: Record<EngagementMessageStatus, string> = {
  scheduled: "border-amber-400/60 text-amber-300",
  sending: "border-foreground/60 text-foreground",
  sent: "border-emerald-400/60 text-emerald-300",
  failed: "border-border text-muted-foreground",
  cancelled: "border-border text-muted-foreground",
  upcoming: "border-border text-muted-foreground",
};

const MESSAGE_LABEL: Record<EngagementMessageStatus, string> = {
  scheduled: "Scheduled",
  sending: "Sending",
  sent: "Sent",
  failed: "Failed",
  cancelled: "Cancelled",
  upcoming: "Upcoming",
};

const GENERIC_ERROR = "Could not load messages. Try again.";

/** Row text: gray until its contact is hovered, focused or open. */
const ROW_TEXT =
  "text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground group-aria-expanded:text-foreground";

interface SequenceEngagementProps {
  sequenceId: string;
  contacts: SequenceContactRow[];
  /** This signal's unsent messages, soonest first and failed last. */
  queue: QueueRow[];
  /** Server `Date.now()` so relative times hydrate identically. */
  referenceNow: number;
  /** The owner's timezone from Settings > Defaults. */
  timeZone: string;
}

/** Replies are the real signal; opens are only a soft one. */
function statusLabel(row: SequenceContactRow): string {
  if (row.status === "replied") return "Replied";
  if (row.status === "opened") {
    return row.opens > 1 ? `Opened ×${row.opens}` : "Opened";
  }
  return "Not engaged";
}

function statusBadgeClass(row: SequenceContactRow): string {
  if (row.status === "replied") return REPLIED_BADGE;
  if (row.status === "opened") return OPENED_BADGE;
  return NONE_BADGE;
}

function proxyHint(row: SequenceContactRow): string | undefined {
  if (row.proxyOpens === 0) return undefined;
  return `${row.proxyOpens} of ${row.opens} opens look automated (image proxies).`;
}

function messageDate(message: EngagementMessage, timeZone: string): string {
  if (message.sentAt !== null) return formatMessageDate(message.sentAt, timeZone);
  if (message.scheduledAt !== null) {
    return formatMessageDate(message.scheduledAt, timeZone);
  }
  return "";
}

/** The contact's next unsent email: its queue state over its step and time. */
function NextEmail({
  row,
  timeZone,
}: {
  row: QueueRow;
  timeZone: string;
}) {
  // Only a stuck email needs its reason spelled out.
  const stuck =
    row.state === "held" || row.state === "blocked" || row.state === "failed";

  return (
    <>
      <span className="flex h-5 items-center">
        <QueueStatusBadge state={row.state} />
      </span>
      <span className={cn("h-4 max-w-full truncate text-xs", ROW_TEXT)}>
        {stepLabel(row.stepPosition)} · {formatMessageDate(row.dueAt, timeZone)}
      </span>
      {stuck ? (
        <span
          title={row.reason}
          className={cn("max-w-full truncate text-xs", ROW_TEXT)}
        >
          {row.reason}
        </span>
      ) : null}
    </>
  );
}

function LastActivity({
  value,
  referenceNow,
  timeZone,
}: {
  value: string | null;
  referenceNow: number;
  timeZone: string;
}) {
  if (value === null) return null;

  return (
    <span
      title={formatMessageDate(value, timeZone)}
      className={cn("h-4 text-xs", ROW_TEXT)}
    >
      {formatRelativeTime(value, referenceNow, timeZone)}
    </span>
  );
}

/** One contact's outbound emails, drawn as the Inbox draws a thread. */
function MessageThread({
  messages,
  to,
  timeZone,
}: {
  messages: EngagementMessage[];
  to: string;
  timeZone: string;
}) {
  const subjectOf = (message: EngagementMessage) =>
    message.subject.trim() === "" ? "(no subject)" : message.subject;
  const subject = subjectOf(messages[0]);

  return (
    <section>
      <header>
        <h3 className="text-base font-medium text-foreground">{subject}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">to {to}</p>
      </header>

      <ol className="mt-3 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {messages.map((message) => (
          <li key={message.id} className="flex gap-3 px-2 pt-2 pb-[5px]">
            <ContactAvatar name="You" seed="you" kind="person" />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <p className="flex min-w-0 items-center gap-2">
                  <span className="text-sm font-medium text-foreground">
                    You
                  </span>
                  <span
                    className={cn(
                      "rounded-sm border px-2 text-xs/[18px] font-medium whitespace-nowrap",
                      MESSAGE_BADGE[message.status],
                    )}
                  >
                    {MESSAGE_LABEL[message.status]}
                  </span>
                </p>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {messageDate(message, timeZone)}
                </span>
              </div>
              <p className="mb-2 truncate text-xs text-muted-foreground">
                to {to} · {message.label}
              </p>
              {subjectOf(message) !== subject ? (
                <p className="mb-2 text-sm font-medium text-foreground">
                  {subjectOf(message)}
                </p>
              ) : null}
              <EmailBody html={message.html} text={message.text} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * Every contact in one sequence and what they did: replied, only opened, or
 * never engaged. Clicking a contact opens that contact's outbound messages —
 * the opener and any follow-ups, with their subject and body — so the next
 * scheduled email can be checked before it sends. Replies stay in the Inbox.
 * A contact with an email still to go also shows its place in the queue.
 */
export function SequenceEngagement({
  sequenceId,
  contacts,
  queue,
  referenceNow,
  timeZone,
}: SequenceEngagementProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [messagesByEnrollment, setMessagesByEnrollment] = useState<
    ReadonlyMap<string, EngagementMessage[]>
  >(() => new Map());
  const [errorByEnrollment, setErrorByEnrollment] = useState<
    ReadonlyMap<string, string>
  >(() => new Map());
  const [loadingId, setLoadingId] = useState<string | null>(null);

  async function loadMessages(enrollmentId: string) {
    setLoadingId(enrollmentId);
    setErrorByEnrollment((current) => {
      const next = new Map(current);
      next.delete(enrollmentId);
      return next;
    });

    try {
      const params = new URLSearchParams({ enrollment_id: enrollmentId });
      const response = await fetch(
        `/api/sequences/${sequenceId}/engagement?${params.toString()}`,
        { headers: { Accept: "application/json" } },
      );

      if (!response.ok) {
        throw new Error(await friendlyApiErrorResponse(response));
      }

      const payload = (await response.json()) as {
        messages?: EngagementMessage[];
      };
      setMessagesByEnrollment((current) =>
        new Map(current).set(enrollmentId, payload.messages ?? []),
      );
    } catch (caught) {
      setErrorByEnrollment((current) =>
        new Map(current).set(
          enrollmentId,
          caught instanceof Error && caught.message.trim() !== ""
            ? caught.message
            : GENERIC_ERROR,
        ),
      );
    } finally {
      setLoadingId((current) => (current === enrollmentId ? null : current));
    }
  }

  function toggle(enrollmentId: string) {
    if (openId === enrollmentId) {
      setOpenId(null);
      return;
    }

    setOpenId(enrollmentId);
    if (
      !messagesByEnrollment.has(enrollmentId) &&
      loadingId !== enrollmentId
    ) {
      void loadMessages(enrollmentId);
    }
  }

  // The queue is soonest first, so the first row seen is the next email.
  const nextByEnrollment = new Map<string, QueueRow>();
  for (const row of queue) {
    if (!nextByEnrollment.has(row.enrollmentId)) {
      nextByEnrollment.set(row.enrollmentId, row);
    }
  }
  const nothingWaiting =
    queue.length === 0 ? (
      <p className="mt-3 text-sm text-muted-foreground">
        Nothing waiting to send.
      </p>
    ) : null;

  if (contacts.length === 0) {
    return (
      <>
        {nothingWaiting}
        <p className="mt-3 text-sm text-muted-foreground">No contacts in this signal.</p>
      </>
    );
  }

  return (
    <>
    {nothingWaiting}
    <ul className="mt-3 divide-y divide-border">
      {contacts.map((row) => {
        const name = row.name ?? row.email;
        const showEmail = name !== row.email;
        const open = openId === row.enrollmentId;
        const messages = messagesByEnrollment.get(row.enrollmentId) ?? null;
        const error = errorByEnrollment.get(row.enrollmentId) ?? null;
        const loading = loadingId === row.enrollmentId;
        const panelId = `engagement-messages-${row.enrollmentId}`;
        const next = nextByEnrollment.get(row.enrollmentId);

        return (
          <li key={row.enrollmentId}>
            <button
              type="button"
              onClick={() => toggle(row.enrollmentId)}
              aria-expanded={open}
              aria-controls={panelId}
              // Fixed columns, so badges and dates line up down the list.
              className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 py-2 text-left outline-none md:grid-cols-[auto_18rem_minmax(0,1fr)_auto]"
            >
              <ContactAvatar
                name={name}
                seed={row.enrollmentId}
                kind="person"
              />
              <span className="flex min-w-0 flex-col items-start gap-0.5">
                <span className="flex h-5 max-w-full items-center gap-1">
                  <span className={cn("truncate text-sm font-medium", ROW_TEXT)}>
                    {name}
                  </span>
                  <ChevronRightIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground/80 transition-transform",
                      open && "rotate-90",
                    )}
                  />
                </span>
                {showEmail ? (
                  <span className={cn("h-4 max-w-full truncate text-xs", ROW_TEXT)}>
                    {row.email}
                  </span>
                ) : null}
              </span>

              <span className="col-start-3 row-start-1 flex flex-col items-end gap-0.5 md:col-start-4">
                <span className="flex h-5 items-center">
                  <span
                    title={proxyHint(row)}
                    className={cn(
                      "rounded-sm border px-2 text-xs/[18px] font-medium whitespace-nowrap",
                      statusBadgeClass(row),
                    )}
                  >
                    {statusLabel(row)}
                  </span>
                </span>
                <LastActivity
                  value={row.lastActivityAt}
                  referenceNow={referenceNow}
                  timeZone={timeZone}
                />
              </span>

              {next ? (
                <span className="col-start-2 flex min-w-0 flex-col items-start gap-0.5 md:col-start-3 md:row-start-1">
                  <NextEmail row={next} timeZone={timeZone} />
                </span>
              ) : null}
            </button>

            {open ? (
              <div id={panelId} className="mt-1 mb-2">
                {loading ? (
                  <p className="px-1 py-2 text-sm text-muted-foreground">
                    <LoadingWord />
                  </p>
                ) : error !== null ? (
                  <div className="px-1 py-2">
                    <p role="alert" className="text-sm text-destructive">
                      {error}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        void loadMessages(row.enrollmentId);
                      }}
                      className="mt-1 text-sm font-medium text-brand hover:underline"
                    >
                      Try again
                    </button>
                  </div>
                ) : messages === null || messages.length === 0 ? (
                  <p className="px-1 py-2 text-sm text-muted-foreground">
                    No messages yet.
                  </p>
                ) : (
                  <MessageThread
                    messages={messages}
                    to={row.email}
                    timeZone={timeZone}
                  />
                )}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
    </>
  );
}
