"use client";

import { ContactAvatar } from "@/components/common/contact-avatar";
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
}

export function ReplyList({
  replies,
  selectedId,
  onSelect,
  referenceNow,
  timeZone,
  readThreadCutoffs,
}: ReplyListProps) {
  return (
    <ul className="max-h-[calc(100vh-12rem)] divide-y divide-border overflow-hidden overflow-y-auto rounded-lg border border-border bg-card">
      {replies.map((reply) => {
        const selected = reply.id === selectedId;
        const name = displayName(reply);
        const cutoff = readThreadCutoffs.get(reply.threadId);
        const occurredMs = Date.parse(reply.occurredAt);
        const seenHere =
          cutoff !== undefined &&
          Number.isFinite(occurredMs) &&
          occurredMs <= cutoff;
        const unread = reply.unread && !seenHere;

        return (
          <li key={reply.id}>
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
                <span className="flex items-baseline gap-2">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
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
                  <time
                    dateTime={reply.occurredAt}
                    title={formatMessageDate(reply.occurredAt, timeZone)}
                    className="shrink-0 text-xs text-muted-foreground"
                  >
                    {formatRelativeTime(reply.occurredAt, referenceNow, timeZone)}
                  </time>
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {reply.sequenceName}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
