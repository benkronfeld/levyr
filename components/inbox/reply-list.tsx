"use client";

import { useEffect, useState } from "react";
import {
  MailIcon,
  MailOpenIcon,
  MoreHorizontalIcon,
  Trash2Icon,
} from "lucide-react";

import { ContactAvatar } from "@/components/common/contact-avatar";
import { Button } from "@/components/ui/button";
import {
  formatMessageDate,
  formatRelativeTime,
} from "@/lib/format/relative-time";
import { latestActivityAt } from "@/lib/inbox/threads";
import type { InboxReplyRow } from "@/lib/inbox/types";
import { cn } from "@/lib/utils";

import { displayName } from "./format";

interface ReplyListProps {
  replies: InboxReplyRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Server `Date.now()` so relative times hydrate identically. */
  referenceNow: number;
  /** The owner's timezone from Settings > Defaults. */
  timeZone: string;
  /**
   * Read cutoff per thread (milliseconds): a row at or before it is seen
   * immediately; a newer reply is still unread.
   */
  readThreadCutoffs: ReadonlyMap<string, number>;
  /** Threads marked unread here, ahead of the next page load. */
  unreadThreadIds: ReadonlySet<string>;
  onMarkUnread: (threadId: string) => void;
  onMarkRead: (reply: InboxReplyRow) => void;
  /** Deletes at once: the second click on the button is the confirmation. */
  onDelete: (reply: InboxReplyRow) => void;
  deletePending: boolean;
}

export function ReplyList({
  replies,
  selectedId,
  onSelect,
  referenceNow,
  timeZone,
  readThreadCutoffs,
  unreadThreadIds,
  onMarkUnread,
  onMarkRead,
  onDelete,
  deletePending,
}: ReplyListProps) {
  // The row whose buttons are out, and whether its delete has had one click.
  const [actionsId, setActionsId] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);

  // A click or Escape anywhere else puts the buttons away.
  useEffect(() => {
    if (actionsId === null) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      const target = event.target;
      if (
        event.type === "pointerdown" &&
        target instanceof Element &&
        target.closest(`[data-row-actions="${actionsId}"]`) !== null
      ) {
        return;
      }
      setActionsId(null);
      setArmed(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [actionsId]);

  return (
    <ul className="max-h-[calc(100vh-12rem)] divide-y divide-border overflow-hidden overflow-y-auto md:-ml-3">
      {replies.map((reply) => {
        const selected = reply.id === selectedId;
        const name = displayName(reply);
        const activityAt = latestActivityAt(reply);
        const cutoff = readThreadCutoffs.get(reply.threadId);
        const occurredMs = Date.parse(reply.occurredAt);
        const seenHere =
          cutoff !== undefined &&
          Number.isFinite(occurredMs) &&
          occurredMs <= cutoff;
        const unread =
          unreadThreadIds.has(reply.threadId) || (reply.unread && !seenHere);
        const open = actionsId === reply.id;
        const confirming = open && armed;
        const MailStateIcon = unread ? MailOpenIcon : MailIcon;
        const mailAction = unread ? "Mark as read" : "Mark as unread";
        const action = "shrink-0 text-muted-foreground hover:text-foreground";

        return (
          <li key={reply.id} className="group relative">
            <button
              type="button"
              onClick={() => onSelect(reply.id)}
              aria-current={selected ? "true" : undefined}
              className={cn(
                "flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                // The open conversation is white and the rest are gray.
                selected
                  ? "text-foreground"
                  : "text-muted-foreground group-hover:text-foreground",
              )}
            >
              <ContactAvatar
                name={name}
                seed={reply.enrollmentId}
                kind="person"
              />
              <span className="min-w-0 flex-1">
                {/* The right padding leaves room for the buttons. */}
                <span
                  className={cn(
                    "flex items-center gap-1.5 transition-[padding] duration-200 ease-out motion-reduce:transition-none",
                    open ? "pr-[5.5rem]" : "pr-8",
                  )}
                >
                    {unread ? (
                      <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full bg-brand"
                      />
                    ) : null}
                    <span
                      className={cn(
                        "truncate text-sm",
                        unread ? "font-semibold" : "font-medium",
                      )}
                    >
                      {unread ? <span className="sr-only">Unread: </span> : null}
                      {name}
                    </span>
                </span>
                <span className="mt-0.5 flex items-baseline gap-3 text-xs">
                  <span className="min-w-0 flex-1 truncate">
                    {reply.sequenceName}
                  </span>
                  <time
                    dateTime={activityAt}
                    title={formatMessageDate(activityAt, timeZone)}
                    className="shrink-0"
                  >
                    {formatRelativeTime(activityAt, referenceNow, timeZone)}
                  </time>
                </span>
              </span>
            </button>
            <div
              data-row-actions={reply.id}
              className="absolute top-1 right-1.5 flex items-center"
            >
              <div
                inert={!open || undefined}
                className={cn(
                  "flex overflow-hidden transition-[width] duration-200 ease-out motion-reduce:transition-none",
                  open ? "w-14" : "w-0",
                )}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${mailAction}: ${name}`}
                  title={mailAction}
                  onClick={() => {
                    setArmed(false);
                    if (unread) onMarkRead(reply);
                    else onMarkUnread(reply.threadId);
                  }}
                  className={cn(action, "size-7")}
                >
                  {/* A new key replays the opening each time it changes. */}
                  <MailStateIcon
                    key={mailAction}
                    aria-hidden="true"
                    className="animate-in zoom-in-75 duration-200 motion-reduce:animate-none"
                  />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={
                    confirming ? `Confirm delete: ${name}` : `Delete: ${name}`
                  }
                  title={confirming ? "Click again to delete" : "Delete"}
                  disabled={deletePending}
                  onClick={() => {
                    if (confirming) onDelete(reply);
                    else setArmed(true);
                  }}
                  className={cn(
                    action,
                    "size-7",
                    confirming && "text-destructive hover:text-destructive",
                  )}
                >
                  <Trash2Icon
                    aria-hidden="true"
                    className={cn(
                      confirming &&
                        "animate-[trash-shake_0.4s_ease-in-out] motion-reduce:animate-none",
                    )}
                  />
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${name}`}
                aria-expanded={open}
                onClick={() => {
                  setArmed(false);
                  setActionsId(open ? null : reply.id);
                }}
                className={cn(action, "size-7")}
              >
                <MoreHorizontalIcon aria-hidden="true" />
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
