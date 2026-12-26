import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { DemoSequencePerformancePage } from "@/components/demo/outreach/sequence-detail";
import { SequencePerformance } from "@/components/sequences/sequence-performance";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { getSequenceDetail } from "@/lib/supabase/sequences";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Performance" };

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function SequencePerformancePage({ params }: PageProps) {
  if (isDemo()) return <DemoSequencePerformancePage />;
  await requireOwner();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const detail = await getSequenceDetail(id);
  if (detail === null) notFound();

  return (
    <SequencePerformance
      metrics={detail.metrics}
      activeEnrollments={detail.active_enrollments}
      totalEnrollments={detail.total_enrollments}
    />
  );
}
