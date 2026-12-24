import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { z } from "zod";

import { SequenceWizard } from "@/components/sequences/wizard/sequence-wizard";
import { Button } from "@/components/ui/button";
import { requireOwner } from "@/lib/auth/current-user";
import { getListTree } from "@/lib/supabase/lists";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { getSequenceDetail } from "@/lib/supabase/sequences";
import { getSettings } from "@/lib/supabase/settings";
import { listTemplates } from "@/lib/supabase/templates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Edit sequence" };

type PageProps = {
  params: Promise<{ id: string }>;
};

function SequenceHeader() {
  return (
    <div className="flex items-center gap-3 border-b border-border pb-3">
      <Link
        href="/sequences"
        aria-label="Back to sequences"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden="true" />
      </Link>
      <h1 className="text-lg font-medium tracking-tight text-foreground">
        Edit sequence
      </h1>
    </div>
  );
}

export default async function EditSequencePage({ params }: PageProps) {
  await requireOwner();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [detail, listTree, templates, mailboxes, settings] = await Promise.all([
    getSequenceDetail(id),
    getListTree("leads"),
    listTemplates({ withRates: false }),
    listMailboxes(),
    getSettings(),
  ]);

  if (detail === null) notFound();

  if (detail.sequence.status !== "draft") {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <SequenceHeader />
        <section className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-base font-medium text-foreground">
            This sequence has launched and can no longer be edited.
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Steps and audience are locked once a sequence launches. Pause or
            resume it from the sequence page instead.
          </p>
          <Button asChild variant="brand" className="mt-4">
            <Link href={`/sequences/${id}`}>View sequence</Link>
          </Button>
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <SequenceWizard
        mode="edit"
        sequence={detail}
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
