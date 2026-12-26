import type { Metadata } from "next";

import { DemoQueuePage } from "@/components/demo/outreach/queue-page";
import { QueueWorkspace } from "@/components/sequences/queue-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { listQueue } from "@/lib/supabase/queue";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Queue" };

export default async function QueuePage() {
  if (isDemo()) return <DemoQueuePage />;
  await requireOwner();

  // Single-user volume: load every row and paginate the table in the client.
  const { rows, timeZone } = await listQueue();

  return (
    <div className="flex flex-col gap-3">
      <QueueWorkspace rows={rows} timeZone={timeZone} />
    </div>
  );
}
