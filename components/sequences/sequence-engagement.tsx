"use client";

import { LoadingWord } from "@/components/common/loading-word";
import { useState } from "react";
import { ChevronRightIcon } from "lucide-react";

import { ContactAvatar } from "@/components/common/contact-avatar";
import { EmailBody } from "@/components/common/email-body";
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
import { cn } from "@/lib/utils";

const REPLIED_BADGE = "bg-emerald-200 text-black";
const OPENED_BADGE = "bg-brand-soft text-black";
const NONE_BADGE = "bg-muted text-foreground";

const MESSAGE_BADGE: Record<EngagementMessageStatus, string> = {
  scheduled: "bg-amber-200 text-black",
  sending: "bg-brand text-black",
  sent: "bg-emerald-200 text-black",
  failed: "bg-muted text-foreground",
  cancelled: "bg-muted text-foreground",
  upcoming: "bg-muted text-foreground",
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

interface SequenceEngagementProps {
  sequenceId: string;
  contacts: SequenceContactRow[];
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

function LastActivity({
  value,
  referenceNow,
  timeZone,
}: {
  value: string | null;
  referenceNow: number;
  timeZone: string;
}) {
  if (value === null) {
    // Keep the column so badges line up, but show nothing: a dash here reads
    // as a stray line beside the expansion chevron.
    return <span aria-hidden="true" className="hidden w-20 shrink-0 sm:block" />;
  }

  return (
    <span
      title={formatMessageDate(value, timeZone)}
      className="hidden w-20 shrink-0 text-right text-xs text-muted-foreground sm:block"
    >
      {formatRelativeTime(value, referenceNow, timeZone)}
    </span>
  );
}

/**
 * Every contact in one sequence and what they did: replied, only opened, or
 * never engaged. Clicking a contact opens that contact's outbound messages —
 * the opener and any follow-ups, with their subject and body — so the next
 * scheduled email can be checked before it sends. Replies stay in the Inbox.
 */
export function SequenceEngagement({
  sequenceId,
  contacts,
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

  if (contacts.length === 0) {
    return (
      <p className="mt-3 text-sm text-muted-foreground">No contacts in this signal.</p>
    );
  }

  return (
    <ul className="mt-3 divide-y divide-border">
      {contacts.map((row) => {
        const name = row.name ?? row.email;
        const showEmail = name !== row.email;
        const open = openId === row.enrollmentId;
        const messages = messagesByEnrollment.get(row.enrollmentId) ?? null;
        const error = errorByEnrollment.get(row.enrollmentId) ?? null;
        const loading = loadingId === row.enrollmentId;
        const panelId = `engagement-messages-${row.enrollmentId}`;

        return (
          <li key={row.enrollmentId}>
            <button
              type="button"
              onClick={() => toggle(row.enrollmentId)}
              aria-expanded={open}
              aria-controls={panelId}
              className="flex w-full items-center gap-3 rounded-md px-1 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
            >
              <ContactAvatar
                name={name}
                seed={row.enrollmentId}
                kind="person"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">
                  {name}
                </span>
                {showEmail ? (
                  <span className="block truncate text-xs text-muted-foreground">
                    {row.email}
                  </span>
                ) : null}
              </span>

              <span
                title={proxyHint(row)}
                className={cn(
                  "shrink-0 rounded-sm px-2 py-0.5 text-xs font-medium whitespace-nowrap",
                  statusBadgeClass(row),
                )}
              >
                {statusLabel(row)}
              </span>

              <LastActivity
                value={row.lastActivityAt}
                referenceNow={referenceNow}
                timeZone={timeZone}
              />

              <ChevronRightIcon
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0 text-muted-foreground/80 transition-transform",
                  open && "rotate-90",
                )}
              />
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
                  // Full emails, laid out like the Inbox thread: one card per
                  // step with its label, status, date, subject, and body.
                  <ol className="flex flex-col gap-2">
                    {messages.map((message) => (
                      <li
                        key={message.id}
                        className="rounded-lg border border-border bg-card px-4 py-4"
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="text-sm font-medium text-foreground">
                              {message.label}
                            </span>
                            <span
                              className={cn(
                                "rounded-sm px-2 py-0.5 text-xs font-medium whitespace-nowrap",
                                MESSAGE_BADGE[message.status],
                              )}
                            >
                              {MESSAGE_LABEL[message.status]}
                            </span>
                          </span>
                          {messageDate(message, timeZone) !== "" ? (
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                              {messageDate(message, timeZone)}
                            </span>
                          ) : null}
                        </div>

                        <p className="mb-2 text-sm font-medium text-foreground">
                          {message.subject.trim() === ""
                            ? "(no subject)"
                            : message.subject}
                        </p>

                        <EmailBody html={message.html} text={message.text} />
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
