"use client";

import { useState } from "react";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { Chatbox } from "@/components/dashboard/chatbox";
import { DashboardFrame } from "@/components/dashboard/dashboard-frame";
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

  // Left blank for the moment the tab's data loads, so that nothing flashes
  // ahead of the entrance.
  if (state === null) {
    return (
      <DashboardFrame role="status" aria-label="Loading">
        {/* Holds the chats sidebar open so the page does not shift. */}
        <SidebarSlot>{null}</SidebarSlot>
      </DashboardFrame>
    );
  }

  const { timezone: timeZone } = state.settings;

  return (
    <DashboardFrame
      footnote={
        <p className="mx-auto max-w-3xl text-center text-xs text-muted-foreground">
          Nothing is sent in this demo. The assistant can draft and change the
          sample data, and what you type is sent to the AI provider (DeepSeek).
        </p>
      }
    >
      <h1 className="intro-rise flex min-h-[2.3125rem] items-center text-2xl font-medium tracking-tight">
        {`${greetingFor(zonedParts(now, timeZone).hour)}, Alex`}
      </h1>
      <Chatbox history examples={EXAMPLES} />
    </DashboardFrame>
  );
}
