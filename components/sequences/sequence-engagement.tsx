import { ContactAvatar } from "@/components/common/contact-avatar";
import type { SequenceContactRow } from "@/lib/engagement/types";
import {
  formatMessageDate,
  formatRelativeTime,
} from "@/lib/format/relative-time";
import { cn } from "@/lib/utils";

const REPLIED_BADGE = "border-emerald-300 bg-emerald-50 text-emerald-800";
const OPENED_BADGE = "border-brand bg-brand/5 text-brand-hover";
const NONE_BADGE = "border-gray-300 bg-white text-gray-600";

interface SequenceEngagementProps {
  contacts: SequenceContactRow[];
  /** Server `Date.now()` so relative times hydrate identically. */
  referenceNow: number;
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

function LastActivity({
  value,
  referenceNow,
}: {
  value: string | null;
  referenceNow: number;
}) {
  if (value === null) {
    return (
      <span className="hidden w-20 shrink-0 text-right text-xs text-gray-500 sm:block">
        —
      </span>
    );
  }

  return (
    <span
      title={formatMessageDate(value)}
      className="hidden w-20 shrink-0 text-right text-xs text-gray-500 sm:block"
    >
      {formatRelativeTime(value, referenceNow)}
    </span>
  );
}

/**
 * Every contact in one sequence and what they did: replied, only opened, or
 * never engaged. The Inbox is the place to act on a reply; this is the signal.
 */
export function SequenceEngagement({
  contacts,
  referenceNow,
}: SequenceEngagementProps) {
  if (contacts.length === 0) {
    return (
      <p className="mt-3 text-sm text-gray-500">No contacts in this sequence.</p>
    );
  }

  return (
    <ul className="mt-3 divide-y divide-gray-200">
      {contacts.map((row) => {
        const name = row.name ?? row.email;
        const showEmail = name !== row.email;

        return (
          <li
            key={row.enrollmentId}
            className="flex items-center gap-3 py-2 first:pt-0 last:pb-0"
          >
            <ContactAvatar
              name={name}
              seed={row.enrollmentId}
              kind="person"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-black">{name}</p>
              {showEmail ? (
                <p className="truncate text-xs text-gray-500">{row.email}</p>
              ) : null}
            </div>

            <span
              title={proxyHint(row)}
              className={cn(
                "shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
                statusBadgeClass(row),
              )}
            >
              {statusLabel(row)}
            </span>

            <LastActivity value={row.lastActivityAt} referenceNow={referenceNow} />
          </li>
        );
      })}
    </ul>
  );
}
