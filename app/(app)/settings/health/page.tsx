import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { HealthWorkspace } from "@/components/settings/health-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { loadHealthReport } from "@/lib/health/report";
import { loadTwoDayReport } from "@/lib/health/two-day/run";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Health" };

export default async function HealthPage() {
  if (isDemo()) notFound();

  await requireOwner();

  // The two-day results must never take the rest of the page down with them.
  const [report, twoDay] = await Promise.all([
    loadHealthReport(),
    loadTwoDayReport().catch((error: unknown) => {
      console.error(
        "two-day report failed:",
        error instanceof Error ? error.name : "unknown error",
      );
      return null;
    }),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <HealthWorkspace report={report} twoDay={twoDay} />
    </div>
  );
}
