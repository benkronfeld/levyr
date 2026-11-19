import type {
  EngagementEventInput,
  EngagementRow,
  SequenceContactInput,
  SequenceContactRow,
} from "@/lib/engagement/types";

/**
 * Pure reduction of raw open/reply events into one Engagement row per
 * enrollment, i.e. one contact × one sequence.
 *
 * Rules:
 * - Group by `enrollmentId` (the one-active-enrollment rule means an
 *   enrollment already identifies a contact within a sequence).
 * - `opens` counts `type === "open"` events; `proxyOpens` counts the subset
 *   flagged `probableProxy`.
 * - `replied` is true when the group has at least one `type === "reply"`.
 * - `lastActivityAt` is the newest `occurredAt` across every event in the
 *   group, opens and replies alike. Timestamps are compared as epochs;
 *   unparseable values are ignored, and a group with no parseable timestamp
 *   is dropped because it cannot be placed in the sort.
 * - Sequence id/name, contact name, and email come from the group's first
 *   event (they are identical within a group).
 * - Rows with a blank email are dropped: the table always has something to
 *   show for a contact.
 * - Sort by last activity descending, then display name (`name ?? email`)
 *   ascending, then `enrollmentId` ascending so equal rows stay stable.
 */
export function aggregateEngagement(
  events: readonly EngagementEventInput[],
): EngagementRow[] {
  const groups = new Map<string, Group>();

  for (const event of events) {
    let group = groups.get(event.enrollmentId);
    if (group === undefined) {
      group = {
        enrollmentId: event.enrollmentId,
        first: event,
        opens: 0,
        proxyOpens: 0,
        replied: false,
        lastEpoch: null,
        lastActivityAt: event.occurredAt,
      };
      groups.set(event.enrollmentId, group);
    }

    if (event.type === "open") {
      group.opens += 1;
      if (event.probableProxy) group.proxyOpens += 1;
    } else if (event.type === "reply") {
      group.replied = true;
    }

    const epoch = parseTimestamp(event.occurredAt);
    if (epoch !== null) {
      if (group.lastEpoch === null || epoch > group.lastEpoch) {
        group.lastEpoch = epoch;
        group.lastActivityAt = event.occurredAt;
      }
    }
  }

  const sortable: SortableRow[] = [];

  for (const group of groups.values()) {
    if (group.lastEpoch === null) continue;
    if (group.first.email.trim() === "") continue;

    sortable.push({
      epoch: group.lastEpoch,
      row: {
        enrollmentId: group.enrollmentId,
        sequenceId: group.first.sequenceId,
        sequenceName: group.first.sequenceName,
        name: group.first.name,
        email: group.first.email,
        opens: group.opens,
        proxyOpens: group.proxyOpens,
        replied: group.replied,
        lastActivityAt: group.lastActivityAt,
      },
    });
  }

  sortable.sort((a, b) => {
    if (a.epoch !== b.epoch) return b.epoch - a.epoch;

    const byName = displayName(a.row).localeCompare(displayName(b.row));
    if (byName !== 0) return byName;

    if (a.row.enrollmentId === b.row.enrollmentId) return 0;
    return a.row.enrollmentId < b.row.enrollmentId ? -1 : 1;
  });

  return sortable.map((entry) => entry.row);
}

/** Accumulator for one enrollment while the event list is being reduced. */
interface Group {
  enrollmentId: string;
  /** The first event seen for the group; its metadata labels the row. */
  first: EngagementEventInput;
  opens: number;
  proxyOpens: number;
  replied: boolean;
  /** Newest parseable timestamp seen so far, for sorting and the guard. */
  lastEpoch: number | null;
  lastActivityAt: string;
}

interface SortableRow {
  row: EngagementRow;
  epoch: number;
}

/** The name shown in the table, and the first sort tie-breaker. */
function displayName(row: EngagementRow): string {
  return row.name ?? row.email;
}

/** Epoch milliseconds, or null when the string is not a parseable date. */
function parseTimestamp(value: string): number | null {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/** Reduced event data for one enrollment, shared by every contact row. */
interface ContactActivity {
  opens: number;
  proxyOpens: number;
  replied: boolean;
  /** Newest parseable timestamp seen so far; null when there is none. */
  lastEpoch: number | null;
  lastActivityAt: string | null;
}

interface SortableContactRow {
  row: SequenceContactRow;
  epoch: number | null;
}

/** Status ranking for the Engagement tab's sort. */
const STATUS_ORDER: Record<SequenceContactRow["status"], number> = {
  replied: 0,
  opened: 1,
  none: 2,
};

/** The name shown for a contact, and a sort tie-breaker. */
function contactDisplayName(row: SequenceContactRow): string {
  return row.name ?? row.email;
}

/**
 * Every contact enrolled in one sequence, with their open/reply events folded
 * in. Unlike `aggregateEngagement`, contacts with no events still get a row:
 * the Engagement tab answers "what happened to each contact", not just "who
 * engaged".
 *
 * Rules (grouping matches `aggregateEngagement`):
 * - Events are grouped by `enrollmentId`; `opens` counts `type === "open"`,
 *   `proxyOpens` the subset flagged `probableProxy`, and `replied` is true when
 *   the group has at least one reply.
 * - `lastActivityAt` is the newest parseable `occurredAt` across opens and
 *   replies. Unparseable timestamps are ignored; a contact whose only events
 *   have unparseable timestamps keeps its counts but a null activity time.
 * - `status` is `"replied"` when any reply exists, else `"opened"` when
 *   `opens > 0`, else `"none"`.
 * - Every contact appears exactly once. Contacts with a blank email are
 *   dropped because there is nothing to display.
 * - Events for enrollments outside `contacts` are ignored; they cannot belong
 *   to this sequence view.
 * - Sort: replied, then opened, then none; within a status newest activity
 *   first (nulls last), then display name (`name ?? email`) ascending, then
 *   `enrollmentId` ascending for stability.
 * - Malformed input is skipped, never thrown: this runs on database rows.
 */
export function listContactEngagement(
  contacts: readonly SequenceContactInput[],
  events: readonly EngagementEventInput[],
): SequenceContactRow[] {
  const contactsById = new Map<string, SequenceContactInput>();

  for (const contact of contacts) {
    if (contact === null || typeof contact !== "object") continue;
    if (typeof contact.enrollmentId !== "string") continue;
    if (typeof contact.email !== "string") continue;

    const email = contact.email.trim();
    if (email === "") continue;
    if (contactsById.has(contact.enrollmentId)) continue;

    contactsById.set(contact.enrollmentId, {
      enrollmentId: contact.enrollmentId,
      name: typeof contact.name === "string" ? contact.name : null,
      email,
    });
  }

  if (contactsById.size === 0) return [];

  const groups = new Map<string, ContactActivity>();

  for (const event of events) {
    if (event === null || typeof event !== "object") continue;
    if (typeof event.enrollmentId !== "string") continue;
    if (!contactsById.has(event.enrollmentId)) continue;

    let group = groups.get(event.enrollmentId);
    if (group === undefined) {
      group = {
        opens: 0,
        proxyOpens: 0,
        replied: false,
        lastEpoch: null,
        lastActivityAt: null,
      };
      groups.set(event.enrollmentId, group);
    }

    if (event.type === "open") {
      group.opens += 1;
      if (event.probableProxy === true) group.proxyOpens += 1;
    } else if (event.type === "reply") {
      group.replied = true;
    }

    if (typeof event.occurredAt !== "string") continue;
    const epoch = parseTimestamp(event.occurredAt);
    if (epoch === null) continue;
    if (group.lastEpoch === null || epoch > group.lastEpoch) {
      group.lastEpoch = epoch;
      group.lastActivityAt = event.occurredAt;
    }
  }

  const rows: SortableContactRow[] = [];

  for (const contact of contactsById.values()) {
    const group = groups.get(contact.enrollmentId);
    const opens = group?.opens ?? 0;
    const replied = group?.replied ?? false;

    rows.push({
      epoch: group?.lastEpoch ?? null,
      row: {
        enrollmentId: contact.enrollmentId,
        name: contact.name,
        email: contact.email,
        status: replied ? "replied" : opens > 0 ? "opened" : "none",
        opens,
        proxyOpens: group?.proxyOpens ?? 0,
        lastActivityAt: group?.lastActivityAt ?? null,
      },
    });
  }

  rows.sort((a, b) => {
    const byStatus = STATUS_ORDER[a.row.status] - STATUS_ORDER[b.row.status];
    if (byStatus !== 0) return byStatus;

    if (a.epoch !== b.epoch) {
      if (a.epoch === null) return 1;
      if (b.epoch === null) return -1;
      return b.epoch - a.epoch;
    }

    const byName = contactDisplayName(a.row).localeCompare(
      contactDisplayName(b.row),
    );
    if (byName !== 0) return byName;

    if (a.row.enrollmentId === b.row.enrollmentId) return 0;
    return a.row.enrollmentId < b.row.enrollmentId ? -1 : 1;
  });

  return rows.map((entry) => entry.row);
}
