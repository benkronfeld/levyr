"use client";

import { MailIcon, MoreHorizontalIcon, Trash2Icon } from "lucide-react";

import { ContactAvatar } from "@/components/common/contact-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  formatMessageDate,
  formatRelativeTime,
} from "@/lib/format/relative-time";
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
  onDelete: (reply: InboxReplyRow) => void;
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
  onDelete,
}: ReplyListProps) {
  return (
    <ul className="max-h-[calc(100vh-12rem)] divide-y divide-border overflow-hidden overflow-y-auto md:-ml-3.5">
      {replies.map((reply) => {
        const selected = reply.id === selectedId;
        const name = displayName(reply);
        const cutoff = readThreadCutoffs.get(reply.threadId);
        const occurredMs = Date.parse(reply.occurredAt);
        const seenHere =
          cutoff !== undefined &&
          Number.isFinite(occurredMs) &&
          occurredMs <= cutoff;
        const unread =
          unreadThreadIds.has(reply.threadId) || (reply.unread && !seenHere);

        return (
          <li key={reply.id} className="relative">
            <button
              type="button"
              onClick={() => onSelect(reply.id)}
              aria-current={selected ? "true" : undefined}
              className={cn(
                "flex w-full items-start gap-3 border-l-2 px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                selected
                  ? "border-brand bg-brand/5"
                  : "border-transparent hover:bg-accent",
              )}
            >
              <ContactAvatar
                name={name}
                seed={reply.enrollmentId}
                kind="person"
              />
              <span className="min-w-0 flex-1">
                {/* The right padding leaves room for the menu button. */}
                <span className="flex items-center gap-1.5 pr-8">
                    {unread ? (
                      <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full bg-brand"
                      />
                    ) : null}
                    <span
                      className={cn(
                        "truncate text-sm text-foreground",
                        unread ? "font-semibold" : "font-medium",
                      )}
                    >
                      {unread ? <span className="sr-only">Unread: </span> : null}
                      {name}
                    </span>
                </span>
                <span className="mt-0.5 flex items-baseline gap-3 text-xs text-muted-foreground">
                  <span className="min-w-0 flex-1 truncate">
                    {reply.sequenceName}
                  </span>
                  <time
                    dateTime={reply.occurredAt}
                    title={formatMessageDate(reply.occurredAt, timeZone)}
                    className="shrink-0"
                  >
                    {formatRelativeTime(reply.occurredAt, referenceNow, timeZone)}
                  </time>
                </span>
              </span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={`Actions for ${name}`}
                className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=open]:bg-secondary data-[state=open]:text-foreground"
              >
                <MoreHorizontalIcon aria-hidden="true" className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  disabled={unread}
                  onSelect={() => onMarkUnread(reply.threadId)}
                >
                  <MailIcon aria-hidden="true" />
                  Mark as unread
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => onDelete(reply)}
                >
                  <Trash2Icon aria-hidden="true" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        );
      })}
    </ul>
  );
}
