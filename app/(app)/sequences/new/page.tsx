import type { Metadata } from "next";

import { DemoNewSequencePage } from "@/components/demo/outreach/wizard-pages";
import { SequenceWizard } from "@/components/sequences/wizard/sequence-wizard";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { getListTree } from "@/lib/supabase/lists";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { getSettings } from "@/lib/supabase/settings";
import { listTemplates } from "@/lib/supabase/templates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "New signal" };

export default async function NewSequencePage() {
  if (isDemo()) return <DemoNewSequencePage />;
  await requireOwner();

  const [listTree, templates, mailboxes, settings] = await Promise.all([
    getListTree("leads"),
    listTemplates({ withRates: false }),
    listMailboxes(),
    getSettings(),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <SequenceWizard
        mode="create"
        listTree={listTree}
        templates={templates}
        mailboxes={mailboxes}
        defaultTimezone={settings.timezone}
        defaultWindowDays={settings.default_window_days}
        defaultWindowStart={settings.default_window_start}
        defaultWindowEnd={settings.default_window_end}
      />
    </div>
  );
}
