"use client";

import { useState } from "react";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { Chatbox } from "@/components/dashboard/chatbox";
import { DashboardFrame } from "@/components/dashboard/dashboard-frame";
import { useDemoState } from "@/lib/demo/store";
import { zonedParts } from "@/lib/engine/time-window";
import { CONTACT_HREF } from "@/lib/landing/contact";

function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

const EXAMPLES = [
  "Find NYC recruiters in my network",
  "Suggest mentors from my contacts",
  "Draft a follow-up to a contact",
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
          Nothing is emailed. Chats go to the AI provider. Want your own version of{" "}
          Levyr?{" "}
          <a
            href={CONTACT_HREF}
            className="underline-offset-2 hover:text-foreground hover:underline focus-visible:underline active:underline"
          >
            Click here
          </a>
          .
        </p>
      }
    >
      <h1 className="intro-rise flex min-h-[2.3125rem] items-center text-2xl font-medium tracking-tight">
        {`${greetingFor(zonedParts(now, timeZone).hour)}, Seymour`}
      </h1>
      <Chatbox history examples={EXAMPLES} />
    </DashboardFrame>
  );
}
