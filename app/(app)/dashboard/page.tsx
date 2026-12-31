import type { Metadata } from "next";

import { DemoDashboardPage } from "@/components/demo/dashboard/demo-dashboard";
import { AgentActivityList } from "@/components/dashboard/agent-activity";
import { Chatbox } from "@/components/dashboard/chatbox";
import { DashboardFrame } from "@/components/dashboard/dashboard-frame";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { zonedParts } from "@/lib/engine/time-window";
import { getSettings } from "@/lib/supabase/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Dashboard" };

function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function DashboardPage() {
  if (isDemo()) return <DemoDashboardPage />;

  await requireOwner();
  const { timezone } = await getSettings();

  return (
    <DashboardFrame footnote={<AgentActivityList timeZone={timezone} />}>
      <Chatbox
        greeting={`${greetingFor(zonedParts(new Date(), timezone).hour)}, Ben`}
        history
      />
    </DashboardFrame>
  );
}
