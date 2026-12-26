"use client";

import { useState } from "react";
import { useParams } from "next/navigation";

import { DemoLoading } from "@/components/demo/demo-loading";
import { SequenceLaunchedNotice } from "@/components/sequences/sequence-launched-notice";
import { SequenceWizard } from "@/components/sequences/wizard/sequence-wizard";
import {
  demoLeadListTree,
  demoSequenceDetail,
  demoWizardTemplates,
} from "@/lib/demo/outreach-data";
import { useDemoState } from "@/lib/demo/store";
import type { DemoState } from "@/lib/demo/types";
import type { SequenceDetail } from "@/lib/sequences/types";

import { DemoSequenceNotFound } from "./sequence-not-found";

function wizardProps(state: DemoState) {
  return {
    listTree: demoLeadListTree(state),
    templates: demoWizardTemplates(state),
    mailboxes: state.mailboxes,
    defaultTimezone: state.settings.timezone,
    defaultWindowDays: state.settings.default_window_days,
    defaultWindowStart: state.settings.default_window_start,
    defaultWindowEnd: state.settings.default_window_end,
  };
}

export function DemoNewSequencePage() {
  const state = useDemoState();
  if (state === null) return <DemoLoading />;

  return (
    <div className="flex flex-col gap-4">
      <SequenceWizard mode="create" {...wizardProps(state)} />
    </div>
  );
}

/**
 * Holds the draft as it was opened, so launching from the wizard does not swap
 * it for the "already launched" notice before it navigates away.
 */
function EditDraft({
  state,
  initial,
}: {
  state: DemoState;
  initial: SequenceDetail;
}) {
  const [detail] = useState(initial);
  if (detail.sequence.status !== "draft") {
    return <SequenceLaunchedNotice sequenceId={detail.sequence.id} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <SequenceWizard mode="edit" sequence={detail} {...wizardProps(state)} />
    </div>
  );
}

export function DemoEditSequencePage() {
  const state = useDemoState();
  const { id } = useParams<{ id: string }>();
  if (state === null) return <DemoLoading />;

  const detail = demoSequenceDetail(state, id);
  if (detail === null) return <DemoSequenceNotFound />;

  return <EditDraft key={id} state={state} initial={detail} />;
}
