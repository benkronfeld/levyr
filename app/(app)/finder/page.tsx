import type { Metadata } from "next";

import { FinderWorkspace } from "@/components/finder/finder-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { getListTree } from "@/lib/supabase/lists";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Finder" };

export default async function FinderPage() {
  await requireOwner();
  const tree = await getListTree("leads");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <h1 className="text-xl font-medium tracking-tight text-black sm:text-2xl">
        Finder
      </h1>
      <FinderWorkspace tree={tree} />
    </div>
  );
}
