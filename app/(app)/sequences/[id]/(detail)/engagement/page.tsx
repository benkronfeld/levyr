import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { DemoSequenceEngagementPage } from "@/components/demo/outreach/sequence-detail";
import { SequenceEngagement } from "@/components/sequences/sequence-engagement";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { listContactEngagement } from "@/lib/engagement/aggregate";
import type { SequenceContactRow } from "@/lib/engagement/types";
import type { QueueRow } from "@/lib/sequences/queue-types";
import {
  listEngagementEvents,
  listSequenceContacts,
} from "@/lib/supabase/engagement";
import { listQueue } from "@/lib/supabase/queue";
import { getSequence } from "@/lib/supabase/sequences";
import { getSettings } from "@/lib/supabase/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Engagement" };

type PageProps = {
  params: Promise<{ id: string }>;
};

interface EngagementPageData {
  rows: SequenceContactRow[];
  queue: QueueRow[];
  referenceNow: number;
  timeZone: string;
}

/**
 * Loaded outside render so the render stays free of clock calls; the
 * timestamp is passed down so server and client agree on relative times.
 */
async function loadEngagementPageData(
  sequenceId: string,
): Promise<EngagementPageData> {
  const [contacts, events, settings, queue] = await Promise.all([
    listSequenceContacts(sequenceId),
    listEngagementEvents(sequenceId),
    getSettings(),
    // Single-user volume: the whole queue is read and narrowed to this signal.
    listQueue(),
  ]);

  return {
    rows: listContactEngagement(contacts, events),
    queue: queue.rows.filter((row) => row.sequenceId === sequenceId),
    referenceNow: Date.now(),
    timeZone: settings.timezone,
  };
}

export default async function SequenceEngagementPage({ params }: PageProps) {
  if (isDemo()) return <DemoSequenceEngagementPage />;
  await requireOwner();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const sequence = await getSequence(id);
  if (sequence === null) notFound();

  const { rows, queue, referenceNow, timeZone } = await loadEngagementPageData(id);

  return (
    <section>
      <h2 className="text-sm font-medium text-foreground">Engagement</h2>
      <SequenceEngagement
        sequenceId={id}
        contacts={rows}
        queue={queue}
        referenceNow={referenceNow}
        timeZone={timeZone}
      />
    </section>
  );
}
