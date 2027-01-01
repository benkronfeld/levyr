import { SequenceSteps } from "@/components/sequences/sequence-steps";
import type { MailboxPublic } from "@/lib/gmail/types";
import { flattenLists } from "@/lib/lists/tree";
import type { ListTree } from "@/lib/lists/types";
import { currentStateLabel } from "@/lib/sequences/state";
import type {
  SequenceAudienceList,
  SequenceDetail,
} from "@/lib/sequences/types";

const WEEKDAY_LABELS: Record<number, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
};

function formatWindowDays(days: readonly number[]): string {
  const unique = [...new Set(days)].sort((a, b) => a - b);
  if (unique.length === 0) return "—";

  const labels = unique.map((day) => WEEKDAY_LABELS[day] ?? String(day));
  if (labels.join(",") === "Mon,Tue,Wed,Thu,Fri") return "Mon–Fri";
  return labels.join(", ");
}

/** Postgres returns "HH:MM:SS"; the overview only needs hours and minutes. */
function formatTimeOfDay(value: string): string {
  const trimmed = value.trim();
  return trimmed.length >= 5 ? trimmed.slice(0, 5) : trimmed;
}

function OverviewField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-foreground/90">{children}</dd>
    </div>
  );
}

interface SequenceOverviewDetailProps {
  detail: SequenceDetail;
  mailboxes: readonly MailboxPublic[];
  listTree: ListTree;
}

/** The Overview tab: the sequence's settings, audience and steps. */
export function SequenceOverviewDetail({
  detail,
  mailboxes,
  listTree: tree,
}: SequenceOverviewDetailProps) {
  const { sequence, current_state } = detail;

  const mailbox =
    sequence.mailbox_id === null
      ? null
      : (mailboxes.find((row) => row.id === sequence.mailbox_id) ?? null);

  const listNameById = new Map(
    flattenLists(tree).map((list) => [list.id, list.name]),
  );
  const audienceLists: SequenceAudienceList[] = sequence.audience_list_ids.map(
    (listId) => ({
      id: listId,
      name: listNameById.get(listId) ?? null,
    }),
  );

  return (
    <div className="flex flex-col gap-4">
      <section className="py-2">
        <dl className="grid grid-cols-2 gap-x-8 gap-y-[1.875rem]">
          <OverviewField label="Sender mailbox">
            {mailbox === null ? (
              "—"
            ) : (
              <span className="break-all">{mailbox.address}</span>
            )}
          </OverviewField>
          <OverviewField label="Sending days">
            {formatWindowDays(sequence.window_days)}
          </OverviewField>
          <OverviewField label="Window">
            {`${formatTimeOfDay(sequence.window_start)}–${formatTimeOfDay(
              sequence.window_end,
            )}`}
          </OverviewField>
          <OverviewField label="Timezone">
            <span className="break-all">{sequence.timezone}</span>
          </OverviewField>
          <OverviewField label="Audience lists">
            {audienceLists.length === 0 ? (
              "—"
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {audienceLists.map((list) => (
                  <li
                    key={list.id}
                    className="max-w-full truncate rounded-sm bg-muted px-2 py-0.5 text-xs text-foreground"
                  >
                    {list.name ?? list.id}
                  </li>
                ))}
              </ul>
            )}
          </OverviewField>
          <OverviewField label="Current state">
            {currentStateLabel(current_state)}
          </OverviewField>
        </dl>
      </section>

      <section className="border-t border-border pt-4">
        <h2 className="text-sm font-medium text-foreground">Steps</h2>
        <SequenceSteps steps={detail.steps} />
      </section>
    </div>
  );
}
