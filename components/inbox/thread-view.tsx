"use client";

import { ContactAvatar } from "@/components/common/contact-avatar";
import { Button } from "@/components/ui/button";
import { formatMessageDate } from "@/lib/format/relative-time";
import type { ThreadMessageView, ThreadView as ThreadViewData } from "@/lib/inbox/types";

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

function ThreadMessage({
  message,
  timeZone,
}: {
  message: ThreadMessageView;
  timeZone: string;
}) {
  const dateLabel = formatMessageDate(message.date, timeZone);
  const sender = message.isOwn ? "You" : shortNames(message.from);
  const address = message.fromEmail ?? message.from;

  return (
    <li className="flex gap-3 px-4 pt-4 pb-[10px]">
      <ContactAvatar
        name={sender}
        seed={address}
        kind="person"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p
            title={message.from}
            className="min-w-0 truncate text-sm font-medium text-foreground"
          >
            {sender}
          </p>
          <time
            dateTime={message.date}
            title={dateLabel}
            className="shrink-0 text-xs tabular-nums text-muted-foreground"
          >
            {dateLabel}
          </time>
        </div>
        <p
          title={[message.to, message.cc].filter(Boolean).join(", ")}
          className="mb-2 truncate text-xs text-muted-foreground"
        >
          {message.to !== "" ? `to ${shortNames(message.to)}` : null}
          {message.cc ? ` · cc ${shortNames(message.cc)}` : null}
        </p>
        <EmailBody html={message.html} text={message.text?.trim() ?? null} />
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
    <section>
      <header>
        <h2 className="text-base font-medium text-foreground">{view.subject}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {recipientLabel !== null ? `to ${recipientLabel} from ` : "from "}
          {view.mailboxAddress}
        </p>
      </header>

      {/* One card, so the conversation reads as a single thread. */}
      <ol className="mt-3 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {view.messages.map((message) => (
          <ThreadMessage key={message.id} message={message} timeZone={timeZone} />
        ))}
      </ol>
    </section>
  );
}
