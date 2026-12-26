"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { z } from "zod";

import { DemoLoading } from "@/components/demo/demo-loading";
import { InboxWorkspace } from "@/components/inbox/inbox-workspace";
import {
  demoInboxReplies,
  demoSequenceOptions,
} from "@/lib/demo/outreach-data";
import { useDemoState } from "@/lib/demo/store";

export function DemoInboxPage() {
  const state = useDemoState();
  const requested = useSearchParams().get("sequence_id");
  const [referenceNow] = useState(() => Date.now());
  if (state === null) return <DemoLoading />;

  const sequenceId = z.uuid().safeParse(requested).success ? requested : null;
  return (
    <div className="flex flex-col gap-3">
      <InboxWorkspace
        replies={demoInboxReplies(state, sequenceId)}
        sequences={demoSequenceOptions(state)}
        activeSequenceId={sequenceId}
        referenceNow={referenceNow}
        timeZone={state.settings.timezone}
      />
    </div>
  );
}
