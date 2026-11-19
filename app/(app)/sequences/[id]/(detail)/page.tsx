import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { SequenceSteps } from "@/components/sequences/sequence-steps";
import { requireOwner } from "@/lib/auth/current-user";
import { flattenLists } from "@/lib/lists/tree";
import { currentStateLabel } from "@/lib/sequences/state";
import type { SequenceAudienceList } from "@/lib/sequences/types";
import { getListTree } from "@/lib/supabase/lists";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { getSequenceDetail } from "@/lib/supabase/sequences";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Overview" };

type PageProps = {
  params: Promise<{ id: string }>;
};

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
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-gray-700">{children}</dd>
    </div>
  );
}

export default async function SequenceOverviewPage({ params }: PageProps) {
  await requireOwner();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const detail = await getSequenceDetail(id);
  if (detail === null) notFound();

  const { sequence, current_state } = detail;

  const [mailboxes, tree] = await Promise.all([
    listMailboxes(),
    getListTree("leads"),
  ]);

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
      <section className="rounded-lg border border-gray-200 bg-white p-4">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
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
                    className="max-w-full truncate rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-700"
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
          <OverviewField label="Opt-out line">
            {sequence.include_optout ? "Included" : "Not included"}
          </OverviewField>
        </dl>
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-4">
        <h2 className="text-sm font-medium text-black">Steps</h2>
        <SequenceSteps steps={detail.steps} />
      </section>
    </div>
  );
}
