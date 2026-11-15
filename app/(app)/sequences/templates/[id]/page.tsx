import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { TemplateEditor } from "@/components/templates/template-editor";
import { requireOwner } from "@/lib/auth/current-user";
import { getTemplate } from "@/lib/supabase/templates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Edit template" };

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function EditTemplatePage({ params }: PageProps) {
  await requireOwner();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const template = await getTemplate(id);
  if (template === null) notFound();

  return (
    <div className="flex flex-col gap-4">
      <TemplateEditor mode="edit" template={template} />
    </div>
  );
}
