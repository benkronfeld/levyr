import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { DemoSequenceOverviewPage } from "@/components/demo/outreach/sequence-detail";
import { SequenceOverviewDetail } from "@/components/sequences/sequence-overview-detail";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { getListTree } from "@/lib/supabase/lists";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { getSequenceDetail } from "@/lib/supabase/sequences";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Overview" };

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function SequenceOverviewPage({ params }: PageProps) {
  if (isDemo()) return <DemoSequenceOverviewPage />;
  await requireOwner();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const detail = await getSequenceDetail(id);
  if (detail === null) notFound();

  const [mailboxes, tree] = await Promise.all([
    listMailboxes(),
    getListTree("leads"),
  ]);

  return (
    <SequenceOverviewDetail
      detail={detail}
      mailboxes={mailboxes}
      listTree={tree}
    />
  );
}
