import type { Metadata } from "next";

import { DemoUsagePage } from "@/components/demo/settings/demo-usage";
import { UsageWorkspace } from "@/components/settings/usage-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { getUsageSummary } from "@/lib/supabase/api-usage";
import { getSettings } from "@/lib/supabase/settings";
import {
  buildUsageReport,
  localDate,
  monthStart,
} from "@/lib/usage/report";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Usage" };

export default async function UsagePage() {
  if (isDemo()) return <DemoUsagePage />;

  await requireOwner();

  const { timezone } = await getSettings();
  const today = localDate(new Date(), timezone);
  const monthRows = await getUsageSummary({
    bucket: "month",
    from: monthStart(today),
    timezone,
  });

  return (
    <div className="mx-auto w-full max-w-3xl">
      <UsageWorkspace report={buildUsageReport({ today, monthRows })} />
    </div>
  );
}
