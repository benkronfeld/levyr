import type { Metadata } from "next";

import { DemoNewSequencePage } from "@/components/demo/outreach/wizard-pages";
import { SequenceWizard } from "@/components/sequences/wizard/sequence-wizard";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { getListTree } from "@/lib/supabase/lists";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { listTemplates } from "@/lib/supabase/templates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "New signal" };

export default async function NewSequencePage() {
  if (isDemo()) return <DemoNewSequencePage />;
  await requireOwner();

  const [listTree, templates, mailboxes] = await Promise.all([
    getListTree("leads"),
    listTemplates({ withRates: false }),
    listMailboxes(),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <SequenceWizard
        mode="create"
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
