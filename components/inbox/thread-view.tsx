"use client";

import { useState } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";

import { ContactAvatar } from "@/components/common/contact-avatar";
import { Button } from "@/components/ui/button";
import { formatMessageDate } from "@/lib/format/relative-time";
import {
  stripQuotedReplyHtml,
  stripQuotedReplyText,
} from "@/lib/inbox/quoted-reply";
import type { ThreadMessageView, ThreadView as ThreadViewData } from "@/lib/inbox/types";
import { templateBodyText } from "@/lib/templates/body";

import { EmailBody } from "@/components/common/email-body";

function ThreadSkeleton() {
  return (
    <div
      role="status"
      className="py-1"
    >
      <span className="sr-only">Loading conversation</span>
      <div className="h-4 w-1/2 animate-pulse rounded bg-secondary" />
      <div className="mt-2 h-3 w-2/3 animate-pulse rounded bg-secondary" />
      <div className="mt-6 space-y-2">
        <div className="h-3 w-full animate-pulse rounded bg-secondary" />
        <div className="h-3 w-11/12 animate-pulse rounded bg-secondary" />
        <div className="h-3 w-3/4 animate-pulse rounded bg-secondary" />
      </div>
    </div>
  );
}

/** `Jane Doe <jane@acme.com>` as its name; a bare address stays as it is. */
function shortNames(addresses: string): string {
  return addresses.replace(/\s*<[^<>]*>/g, (match, offset: number) =>
    addresses.slice(0, offset).trim().replace(/.*,/, "").trim() === ""
      ? match.replace(/[<>]/g, "").trim()
      : "",
  );
}

/**
 * Drops the blank lines a mail client leaves at the end, which would make the
 * space under a message taller than the space over it.
 */
function trimBlankEnd(html: string): string {
  return html.replace(
    /(?:\s|&nbsp;|<br\b[^>]*>|<(div|p)\b[^>]*>(?:\s|&nbsp;|<br\b[^>]*>)*<\/\1>)+(?=(?:<\/(?:div|body|html)>\s*)*$)/i,
    "",
  );
}

/** What the sender wrote, as one run of text for a condensed message. */
function snippet(message: ThreadMessageView): string {
  const text = message.text?.trim()
    ? stripQuotedReplyText(message.text)
    : templateBodyText(
        stripQuotedReplyHtml(message.html ?? "").replace(
          /<(style|script)\b[\s\S]*?<\/\1\s*>/gi,
          "",
        ),
      );
  return text.replace(/\s+/g, " ").trim();
}

function ThreadMessage({
  message,
  timeZone,
  expanded,
  onToggle,
}: {
  message: ThreadMessageView;
  timeZone: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const dateLabel = formatMessageDate(message.date, timeZone);
  const sender = message.isOwn ? "You" : shortNames(message.from);
  const address = message.fromEmail ?? message.from;

  const date = (
    <time
      dateTime={message.date}
      title={dateLabel}
      className="shrink-0 text-xs tabular-nums text-foreground"
    >
      {dateLabel}
    </time>
  );

  if (!expanded) {
    return (
      <li>
        <button
          type="button"
          aria-expanded={false}
          onClick={onToggle}
          className="flex w-full cursor-pointer gap-3 px-4 py-6 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
        >
          <ContactAvatar
            name={sender}
            seed={address}
            kind="person"
            className="size-10 text-sm"
          />
          <span className="min-w-0 flex-1">
            <span className="flex h-5 items-center justify-between gap-3 leading-5">
              <span className="flex min-w-0 items-center gap-1">
                <span className="truncate text-sm font-medium text-foreground">
                  {sender}
                </span>
                <ChevronUpIcon aria-hidden="true" className="size-4 shrink-0" />
              </span>
              {date}
            </span>
            <span className="block h-5 truncate text-sm leading-5 text-foreground">
              {snippet(message)}
            </span>
          </span>
        </button>
      </li>
    );
  }

  return (
    <li className="flex gap-3 px-4 py-6">
      <ContactAvatar
        name={sender}
        seed={address}
        kind="person"
        className="size-10 text-sm"
      />
      <div className="min-w-0 flex-1">
        {/* Two 20px lines, together exactly as tall as the icon. */}
        <div className="flex h-5 items-center justify-between gap-3 leading-5">
          <p title={message.from} className="min-w-0">
            <button
              type="button"
              aria-expanded
              onClick={onToggle}
              className="flex max-w-full cursor-pointer items-center gap-1 rounded-xs text-sm font-medium text-foreground outline-none focus-visible:underline"
            >
              <span className="truncate">{sender}</span>
              <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0" />
            </button>
          </p>
          {date}
        </div>
        <p
          title={[message.to, message.cc].filter(Boolean).join(", ")}
          className="mb-2 h-5 truncate text-sm leading-5 text-muted-foreground"
        >
          {message.to !== "" ? `to ${shortNames(message.to)}` : null}
          {message.cc ? ` · cc ${shortNames(message.cc)}` : null}
        </p>
        <EmailBody
          html={message.html === null ? null : trimBlankEnd(message.html)}
          text={message.text?.trim() ?? null}
        />
      </div>
    </li>
  );
}

interface ThreadViewProps {
  status: "loading" | "ready" | "error" | "idle";
  view: ThreadViewData | null;
  error: string | null;
  /** The owner's timezone from Settings > Defaults. */
  timeZone: string;
  onRetry: () => void;
}

export function ThreadView({
  status,
  view,
  error,
  timeZone,
  onRetry,
}: ThreadViewProps) {
  // Messages flipped by hand: the newest starts open, the rest condensed.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(() => new Set());
  function toggle(id: string) {
    setToggled((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  if (status === "loading") return <ThreadSkeleton />;

  if (status === "error") {
    return (
      <div
        role="alert"
        className="text-sm text-destructive"
      >
        <p>{error ?? "Something went wrong. Try again."}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={onRetry}
        >
          Retry
        </Button>
      </div>
    );
  }

  if (status !== "ready" || view === null) return null;

  const recipientLabel =
    view.recipient === null
      ? null
      : (view.recipient.name ?? view.recipient.email);

  return (
    <section>
      <header>
        <h2 className="text-[17px] font-medium text-foreground">{view.subject}</h2>
        <p className="mt-0.5 flex flex-wrap gap-x-5 text-xs text-foreground">
          {recipientLabel !== null ? (
            <span className="text-muted-foreground">to: {recipientLabel}</span>
          ) : null}
          <span>from: {view.mailboxAddress}</span>
        </p>
      </header>

      {/* One card, so the conversation reads as a single thread. */}
      <ol className="mt-3 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {view.messages.map((message, index) => {
          const newest = index === view.messages.length - 1;
          return (
            <ThreadMessage
              key={message.id}
              message={message}
              timeZone={timeZone}
              expanded={newest !== toggled.has(message.id)}
              onToggle={() => toggle(message.id)}
            />
          );
        })}
      </ol>
    </section>
  );
}
