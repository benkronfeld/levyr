import type { Metadata } from "next";

import { DemoNewTemplatePage } from "@/components/demo/network/demo-new-template-page";
import { TemplateEditor } from "@/components/templates/template-editor";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Create template" };

export default async function NewTemplatePage() {
  if (isDemo()) return <DemoNewTemplatePage />;
  await requireOwner();

  return (
    <div className="flex flex-col gap-4">
      <TemplateEditor mode="create" />
    </div>
  );
}
