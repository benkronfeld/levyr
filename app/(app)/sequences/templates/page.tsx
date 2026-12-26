import type { Metadata } from "next";

import { DemoTemplatesPage } from "@/components/demo/network/demo-templates-page";
import { TemplatesWorkspace } from "@/components/templates/templates-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { listTemplates } from "@/lib/supabase/templates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Templates" };

export default async function TemplatesPage() {
  if (isDemo()) return <DemoTemplatesPage />;
  await requireOwner();

  // listTemplates own the displayed order: the first row is the default.
  const templates = await listTemplates({ withRates: false });

  return (
    <div className="flex flex-col gap-5">
      <TemplatesWorkspace templates={templates} />
    </div>
  );
}
