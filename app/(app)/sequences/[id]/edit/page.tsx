import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { DemoEditSequencePage } from "@/components/demo/outreach/wizard-pages";
import { SequenceLaunchedNotice } from "@/components/sequences/sequence-launched-notice";
import { SequenceWizard } from "@/components/sequences/wizard/sequence-wizard";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { getListTree } from "@/lib/supabase/lists";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { getSequenceDetail } from "@/lib/supabase/sequences";
import { listTemplates } from "@/lib/supabase/templates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Edit signal" };

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function EditSequencePage({ params }: PageProps) {
  if (isDemo()) return <DemoEditSequencePage />;
  await requireOwner();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [detail, listTree, templates, mailboxes] = await Promise.all([
    getSequenceDetail(id),
    getListTree("leads"),
    listTemplates({ withRates: false }),
    listMailboxes(),
  ]);

  if (detail === null) notFound();

  if (detail.sequence.status !== "draft") {
    return <SequenceLaunchedNotice sequenceId={id} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <SequenceWizard
        mode="edit"
        sequence={detail}
        listTree={listTree}
        templates={templates}
        mailboxes={mailboxes}
        defaultMailboxId={
          mailboxes.find(
            (mailbox) =>
              mailbox.status === "active" &&
              mailbox.address.toLowerCase().startsWith("ben.e.kronfeld"),
          )?.id ?? null
        }
      />
    </div>
  );
}
