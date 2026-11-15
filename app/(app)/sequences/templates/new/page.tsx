import type { Metadata } from "next";

import { TemplateEditor } from "@/components/templates/template-editor";
import { requireOwner } from "@/lib/auth/current-user";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "New template" };

export default async function NewTemplatePage() {
  await requireOwner();

  return (
    <div className="flex flex-col gap-4">
      <TemplateEditor mode="create" />
    </div>
  );
}
