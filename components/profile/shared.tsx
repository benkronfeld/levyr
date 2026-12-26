"use client";

import { type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import type { LeadPriority, SendingStatus } from "@/lib/leads/types";
import { cn } from "@/lib/utils";

/** The muted dash used when a profile fact is empty. */
export function EmptyValue() {
  return <span className="text-muted-foreground">—</span>;
}

export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

/**
 * Label and value rows; a null or empty value shows a dash. `compact` puts
 * them two to a row, each label above its value.
 */
export function Facts({
  items,
  compact = false,
}: {
  items: readonly { label: string; value: ReactNode }[];
  compact?: boolean;
}) {
  return (
    <dl
      className={cn(
        "text-sm",
        compact ? "grid grid-cols-2 gap-x-3 gap-y-2.5" : "space-y-2",
      )}
    >
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            "min-w-0",
            !compact && "grid grid-cols-[7rem_minmax(0,1fr)] gap-2",
          )}
        >
          <dt
            className={cn("text-muted-foreground", compact && "text-xs")}
          >
            {item.label}
          </dt>
          <dd className="min-w-0 break-words text-foreground/90">
            {item.value === null || item.value === "" ? (
              <EmptyValue />
            ) : (
              item.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A link for http(s) URLs only; anything else stays plain text. */
export function ExternalLink({
  url,
  children,
}: {
  url: string;
  children?: ReactNode;
}) {
  const label =
    children ?? url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  if (!/^https?:\/\//i.test(url)) return <span>{label}</span>;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="break-all text-brand hover:underline"
    >
      {label}
    </a>
  );
}

export function EmailLink({ email }: { email: string }) {
  return (
    <a
      href={`mailto:${email}`}
      className="break-all text-brand hover:underline"
    >
      {email}
    </a>
  );
}

const STATUS_LABELS: Record<SendingStatus, string> = {
  not_enrolled: "Not enrolled",
  active: "Active",
  replied: "Replied",
  bounced: "Bounced",
  completed: "Completed",
  stopped: "Stopped",
};

const STATUS_CLASS: Record<SendingStatus, string> = {
  not_enrolled: "bg-muted text-foreground",
  active: "bg-brand text-black",
  replied: "bg-emerald-200 text-black",
  bounced: "bg-muted text-foreground",
  completed: "bg-emerald-200 text-black",
  stopped: "bg-muted text-foreground",
};

export function StatusBadge({ status }: { status: SendingStatus }) {
  return (
    <Badge variant="outline" className={cn("font-normal", STATUS_CLASS[status])}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

export const PRIORITY_LABELS: Record<LeadPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

const PRIORITY_CLASS: Record<LeadPriority, string> = {
  low: "border border-blue-400/60 text-blue-300",
  medium: "border border-amber-400/60 text-amber-300",
  high: "border border-red-400/60 text-red-300",
};

export function PriorityBadge({ priority }: { priority: LeadPriority }) {
  return (
    <Badge
      variant="outline"
      className={cn("font-normal", PRIORITY_CLASS[priority])}
    >
      {PRIORITY_LABELS[priority]} priority
    </Badge>
  );
}

export function ListNames({ names }: { names: readonly string[] }) {
  if (names.length === 0) return <Note>Not in any list.</Note>;

  return (
    <div className="flex flex-wrap gap-1.5">
      {names.map((name, index) => (
        <Badge
          key={`${name}-${index}`}
          variant="secondary"
          className="max-w-full font-normal"
        >
          <span className="truncate">{name}</span>
        </Badge>
      ))}
    </div>
  );
}

/**
 * The two-column body shared by both profiles; one column on small screens. It
 * fills the popup's fixed height and scrolls inside it: each column on its own,
 * or the whole body when there is one column.
 */
export function ProfileColumns({
  left,
  right,
}: {
  left: ReactNode;
  right: ReactNode;
}) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-6 overflow-y-auto border-t border-border pt-3 md:grid-cols-2 md:grid-rows-1 md:content-stretch md:gap-0 md:overflow-hidden [scrollbar-color:rgb(255_255_255/0.2)_transparent] [scrollbar-width:thin]">
      <div className="min-w-0 space-y-5 md:min-h-0 md:overflow-y-auto md:pr-8 [scrollbar-color:rgb(255_255_255/0.2)_transparent] [scrollbar-width:thin]">
        {left}
      </div>
      <div className="min-w-0 space-y-6 md:min-h-0 md:overflow-y-auto md:border-l md:border-border md:pr-2 md:pl-8 [scrollbar-color:rgb(255_255_255/0.2)_transparent] [scrollbar-width:thin]">
        {right}
      </div>
    </div>
  );
}
