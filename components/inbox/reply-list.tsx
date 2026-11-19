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
}

export function ReplyList({
  replies,
  selectedId,
  onSelect,
  referenceNow,
}: ReplyListProps) {
  return (
    <ul className="max-h-[calc(100vh-12rem)] divide-y divide-gray-200 overflow-hidden overflow-y-auto rounded-lg border border-gray-200 bg-white">
      {replies.map((reply) => {
        const selected = reply.id === selectedId;
        const name = displayName(reply);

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
                  : "border-transparent hover:bg-gray-50",
              )}
            >
              <ContactAvatar
                name={name}
                seed={reply.enrollmentId}
                kind="person"
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-black">
                    {name}
                  </span>
                  <time
                    dateTime={reply.occurredAt}
                    title={formatMessageDate(reply.occurredAt)}
                    className="shrink-0 text-xs text-gray-500"
                  >
                    {formatRelativeTime(reply.occurredAt, referenceNow)}
                  </time>
                </span>
                <span className="mt-0.5 block truncate text-xs text-gray-500">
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
