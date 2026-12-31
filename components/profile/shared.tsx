"use client";

import { type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import type { LeadPriority } from "@/lib/leads/types";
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

export const PRIORITY_LABELS: Record<LeadPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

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
 * The body shared by both profiles: one column that fills the side panel and
 * scrolls inside it.
 */
export function ProfileBody({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6">
      {children}
    </div>
  );
}
