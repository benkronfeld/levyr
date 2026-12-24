"use client";

import { Button } from "@/components/ui/button";
import { formatMessageDate } from "@/lib/format/relative-time";
import type { ThreadMessageView, ThreadView as ThreadViewData } from "@/lib/inbox/types";
import { cn } from "@/lib/utils";

import { EmailBody, OWN_MESSAGE_BACKGROUND } from "@/components/common/email-body";

function ThreadSkeleton() {
  return (
    <div
      role="status"
      className="rounded-lg border border-border bg-card p-4"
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

function ThreadMessage({
  message,
  timeZone,
}: {
  message: ThreadMessageView;
  timeZone: string;
}) {
  const dateLabel = formatMessageDate(message.date, timeZone);

  return (
    <li
      className={cn(
        "rounded-lg border px-4 py-4",
        message.isOwn
          ? "border-brand/25 bg-brand/5"
          : "border-border bg-card",
      )}
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 truncate text-sm font-medium text-foreground">
          {message.from}
        </p>
        <time
          dateTime={message.date}
          title={dateLabel}
          className="shrink-0 text-xs tabular-nums text-muted-foreground"
        >
          {dateLabel}
        </time>
      </div>
      <EmailBody
        html={message.html}
        text={message.text}
        background={message.isOwn ? OWN_MESSAGE_BACKGROUND : undefined}
      />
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
  if (status === "loading") return <ThreadSkeleton />;

  if (status === "error") {
    return (
      <div
        role="alert"
        className="rounded-md border border-red-500/30 bg-red-500/15 px-3 py-2 text-sm text-red-300"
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
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-base font-medium text-foreground">{view.subject}</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {recipientLabel !== null ? `to ${recipientLabel} from ` : "from "}
          {view.mailboxAddress}
        </p>
      </header>

      <ol className="flex flex-col gap-3 p-3">
        {view.messages.map((message) => (
          <ThreadMessage key={message.id} message={message} timeZone={timeZone} />
        ))}
      </ol>
    </section>
  );
}
