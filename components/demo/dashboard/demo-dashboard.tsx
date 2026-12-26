"use client";

import { useState } from "react";

import { Chatbox } from "@/components/dashboard/chatbox";
import { DashboardFrame } from "@/components/dashboard/dashboard-frame";
import { DemoLoading } from "@/components/demo/demo-loading";
import { useDemoState } from "@/lib/demo/store";
import { zonedParts } from "@/lib/engine/time-window";

function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

const EXAMPLES = [
  "Find recruiters in New York",
  "Suggest five potential mentors",
  "Draft a follow-up email",
];

export function DemoDashboardPage() {
  const state = useDemoState();
  const [now] = useState(() => new Date());

  if (state === null) return <DemoLoading />;

  const { timezone: timeZone } = state.settings;

  return (
    <DashboardFrame
      footnote={
        <p className="mx-auto max-w-3xl text-center text-xs text-muted-foreground">
          Nothing is sent in this demo, and the demo assistant can only read the
          sample data. What you type is sent to the AI provider (DeepSeek).
        </p>
      }
    >
      <h1 className="chat-rise flex min-h-[2.3125rem] items-center text-2xl font-medium tracking-tight">
        {greetingFor(zonedParts(now, timeZone).hour)}
      </h1>
      <Chatbox history examples={EXAMPLES} />
    </DashboardFrame>
  );
}
