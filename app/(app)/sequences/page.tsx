import type { Metadata } from "next";

import { SequencesWorkspace } from "@/components/sequences/sequences-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { listSequencesWithMetrics } from "@/lib/supabase/sequences";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Sequences" };

export default async function AllSequencesPage() {
  await requireOwner();

  // Single-user volume: load every row and paginate the table in the client.
  const sequences = await listSequencesWithMetrics();

  return (
    <div className="flex flex-col gap-3">
      <SequencesWorkspace sequences={sequences} />
    </div>
  );
}
