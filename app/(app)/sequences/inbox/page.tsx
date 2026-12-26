import type { Metadata } from "next";
import { z } from "zod";

import { DemoInboxPage } from "@/components/demo/outreach/inbox-page";
import { InboxWorkspace } from "@/components/inbox/inbox-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { listInboxReplies } from "@/lib/supabase/inbox";
import { getSettings } from "@/lib/supabase/settings";
import { listSequenceOptions } from "@/lib/supabase/sequences";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Inbox" };

type PageProps = {
  searchParams: Promise<{ sequence_id?: string | string[] }>;
};

/** First value wins; anything that is not a UUID falls back to "all". */
function parseSequenceId(
  value: string | string[] | undefined,
): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  if (first === undefined || first.trim().length === 0) return null;

  const parsed = z.uuid().safeParse(first);
  return parsed.success ? parsed.data : null;
}

/**
 * Loaded outside the component so the render stays free of clock calls; the
 * timestamp is passed down so server and client agree on relative times.
 */
async function loadInboxPageData(sequenceId: string | null) {
  const [replies, sequences, settings] = await Promise.all([
    listInboxReplies(sequenceId),
    listSequenceOptions(),
    getSettings(),
  ]);

  return {
    replies,
    sequences,
    referenceNow: Date.now(),
    timeZone: settings.timezone,
  };
}

export default async function InboxPage({ searchParams }: PageProps) {
  if (isDemo()) return <DemoInboxPage />;
  await requireOwner();

  const sequenceId = parseSequenceId((await searchParams).sequence_id);
  const { replies, sequences, referenceNow, timeZone } =
    await loadInboxPageData(sequenceId);

  return (
    <div className="flex flex-col gap-3">
      <InboxWorkspace
        replies={replies}
        sequences={sequences}
        activeSequenceId={sequenceId}
        referenceNow={referenceNow}
        timeZone={timeZone}
      />
    </div>
  );
}
