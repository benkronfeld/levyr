import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { HealthWorkspace } from "@/components/settings/health-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { loadHealthReport } from "@/lib/health/report";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Health" };

export default async function HealthPage() {
  if (isDemo()) notFound();

  await requireOwner();

  return (
    <div className="mx-auto w-full max-w-3xl">
      <HealthWorkspace report={await loadHealthReport()} />
    </div>
  );
}
