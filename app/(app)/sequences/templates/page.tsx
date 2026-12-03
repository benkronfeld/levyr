import type { Metadata } from "next";

import { TemplatesWorkspace } from "@/components/templates/templates-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { listTemplates } from "@/lib/supabase/templates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Templates" };

export default async function TemplatesPage() {
  await requireOwner();

  // listTemplates own the displayed order: the first row is the default.
  const templates = await listTemplates({ withRates: false });

  return (
    <div className="flex flex-col gap-5">
      <TemplatesWorkspace templates={templates} />
    </div>
  );
}
