import type { Metadata } from "next";

import { DemoSequencesPage } from "@/components/demo/outreach/sequences-page";
import { SequencesWorkspace } from "@/components/sequences/sequences-workspace";
import { StatsPanel } from "@/components/sequences/stats-panel";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { loadDashboard } from "@/lib/supabase/dashboard";
import { listSequencesWithMetrics } from "@/lib/supabase/sequences";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Signals" };

export default async function AllSequencesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (isDemo()) return <DemoSequencesPage />;
  await requireOwner();
  const { view } = await searchParams;

  // Single-user volume: load every row and paginate the table in the client.
  const [sequences, stats] = await Promise.all([
    listSequencesWithMetrics(),
    loadDashboard({
      view: view === "month" || view === "year" ? view : "week",
      mailboxId: null,
    }),
  ]);

  return (
    <div className="flex flex-col gap-3">
      <SequencesWorkspace
        sequences={sequences}
        overview={<StatsPanel data={stats} />}
      />
    </div>
  );
}
