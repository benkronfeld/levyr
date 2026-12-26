"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";

import { DemoLoading } from "@/components/demo/demo-loading";
import { SequencesWorkspace } from "@/components/sequences/sequences-workspace";
import { StatsPanel } from "@/components/sequences/stats-panel";
import { buildDemoDashboard } from "@/lib/demo/dashboard";
import { demoSequenceRows } from "@/lib/demo/outreach-data";
import { useDemoState } from "@/lib/demo/store";

export function DemoSequencesPage() {
  const state = useDemoState();
  const params = useSearchParams();
  const [now] = useState(() => new Date());
  if (state === null) return <DemoLoading />;

  const view = params.get("view");
  const stats = buildDemoDashboard(state, {
    view: view === "month" || view === "year" ? view : "week",
    mailboxId: params.get("mailbox"),
    now,
  });

  return (
    <div className="flex flex-col gap-3">
      <SequencesWorkspace
        sequences={demoSequenceRows(state)}
        overview={<StatsPanel data={stats} />}
      />
    </div>
  );
}
