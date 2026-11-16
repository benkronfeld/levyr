import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import {
  SequenceDetail,
  type SequenceAudienceList,
} from "@/components/sequences/sequence-detail";
import { requireOwner } from "@/lib/auth/current-user";
import { flattenLists } from "@/lib/lists/tree";
import { getListTree } from "@/lib/supabase/lists";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { getSequenceDetail } from "@/lib/supabase/sequences";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Sequence" };

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function SequencePage({ params }: PageProps) {
  await requireOwner();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const detail = await getSequenceDetail(id);
  if (detail === null) notFound();

  const [mailboxes, tree] = await Promise.all([
    listMailboxes(),
    getListTree("leads"),
  ]);

  const mailbox =
    detail.sequence.mailbox_id === null
      ? null
      : (mailboxes.find((row) => row.id === detail.sequence.mailbox_id) ??
        null);

  const listNameById = new Map(
    flattenLists(tree).map((list) => [list.id, list.name]),
  );
  const audienceLists: SequenceAudienceList[] =
    detail.sequence.audience_list_ids.map((listId) => ({
      id: listId,
      name: listNameById.get(listId) ?? null,
    }));

  return (
    <div className="flex flex-col gap-5">
      <SequenceDetail
        detail={detail}
        senderAddress={mailbox?.address ?? null}
        audienceLists={audienceLists}
      />
    </div>
  );
}
