"use client";

import { DemoLoading } from "@/components/demo/demo-loading";
import { QueueWorkspace } from "@/components/sequences/queue-workspace";
import { demoQueue } from "@/lib/demo/outreach-data";
import { useDemoState } from "@/lib/demo/store";

export function DemoQueuePage() {
  const state = useDemoState();
  if (state === null) return <DemoLoading />;

  const { rows, timeZone } = demoQueue(state);
  return (
    <div className="flex flex-col gap-3">
      <QueueWorkspace rows={rows} timeZone={timeZone} />
    </div>
  );
}
