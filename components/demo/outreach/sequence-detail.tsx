"use client";

import { useState } from "react";
import { useParams } from "next/navigation";

import { DemoLoading } from "@/components/demo/demo-loading";
import { SequenceEngagement } from "@/components/sequences/sequence-engagement";
import { SequenceHeader } from "@/components/sequences/sequence-header";
import { SequenceOverviewDetail } from "@/components/sequences/sequence-overview-detail";
import { SequencePerformance } from "@/components/sequences/sequence-performance";
import { SequenceTabs } from "@/components/sequences/sequence-tabs";
import {
  demoEngagement,
  demoLeadListTree,
  demoSequenceDetail,
} from "@/lib/demo/outreach-data";
import { useDemoState } from "@/lib/demo/store";
import { listContactEngagement } from "@/lib/engagement/aggregate";

import { DemoSequenceNotFound } from "./sequence-not-found";

/** The frame around the sequence tabs; it also handles a missing sequence. */
export function DemoSequenceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const state = useDemoState();
  const { id } = useParams<{ id: string }>();
  if (state === null) return <DemoLoading />;

  const sequence = state.sequences.find((row) => row.id === id);
  if (sequence === undefined) return <DemoSequenceNotFound />;

  return (
    <div className="flex flex-col gap-4">
      <SequenceHeader sequence={sequence} />
      <SequenceTabs sequenceId={id} />
      {children}
    </div>
  );
}

export function DemoSequenceOverviewPage() {
  const state = useDemoState();
  const { id } = useParams<{ id: string }>();
  const detail = state === null ? null : demoSequenceDetail(state, id);
  if (state === null || detail === null) return null;

  return (
    <SequenceOverviewDetail
      detail={detail}
      mailboxes={state.mailboxes}
      listTree={demoLeadListTree(state)}
    />
  );
}

export function DemoSequencePerformancePage() {
  const state = useDemoState();
  const { id } = useParams<{ id: string }>();
  const detail = state === null ? null : demoSequenceDetail(state, id);
  if (detail === null) return null;

  return (
    <SequencePerformance
      metrics={detail.metrics}
      activeEnrollments={detail.active_enrollments}
      totalEnrollments={detail.total_enrollments}
    />
  );
}

export function DemoSequenceEngagementPage() {
  const state = useDemoState();
  const { id } = useParams<{ id: string }>();
  const [referenceNow] = useState(() => Date.now());
  if (state === null) return null;

  const { contacts, events } = demoEngagement(state, id);
  return (
    <section>
      <h2 className="text-sm font-medium text-foreground">Engagement</h2>
      <SequenceEngagement
        sequenceId={id}
        contacts={listContactEngagement(contacts, events)}
        referenceNow={referenceNow}
        timeZone={state.settings.timezone}
      />
    </section>
  );
}
