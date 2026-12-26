import { notFound } from "next/navigation";
import { z } from "zod";

import { DemoSequenceLayout } from "@/components/demo/outreach/sequence-detail";
import { SequenceHeader } from "@/components/sequences/sequence-header";
import { SequenceTabs } from "@/components/sequences/sequence-tabs";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { getSequence } from "@/lib/supabase/sequences";

export const dynamic = "force-dynamic";

type LayoutProps = {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
};

/**
 * Shared frame for the four sequence tabs: identity and actions, then the
 * section navigation. The draft editor (`/sequences/[id]/edit`) sits outside
 * this group and keeps its own full-page layout.
 */
export default async function SequenceDetailLayout({
  children,
  params,
}: LayoutProps) {
  if (isDemo()) return <DemoSequenceLayout>{children}</DemoSequenceLayout>;
  await requireOwner();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const sequence = await getSequence(id);
  if (sequence === null) notFound();

  return (
    <div className="flex flex-col gap-4">
      <SequenceHeader sequence={sequence} />
      <SequenceTabs sequenceId={id} />
      {children}
    </div>
  );
}
