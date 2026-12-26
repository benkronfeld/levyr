"use client";

import { useState } from "react";
import { notFound, useParams } from "next/navigation";

import { DemoLoading } from "@/components/demo/demo-loading";
import { TemplateEditor } from "@/components/templates/template-editor";
import { templatesView } from "@/lib/demo/handlers/network";
import { useDemoState } from "@/lib/demo/store";
import type { DemoState } from "@/lib/demo/types";

/**
 * Keeps the template it opened with, so deleting it here does not turn the page
 * into a 404 while the editor is still navigating away.
 */
function Editor({ state, id }: { state: DemoState; id: string }) {
  const [template] = useState(() =>
    templatesView(state).find((row) => row.id === id),
  );
  if (template === undefined) notFound();

  return (
    <div className="flex flex-col gap-4">
      <TemplateEditor mode="edit" template={template} />
    </div>
  );
}

export function DemoEditTemplatePage() {
  const state = useDemoState();
  const { id } = useParams<{ id: string }>();
  if (state === null) return <DemoLoading />;

  return <Editor key={id} state={state} id={id} />;
}
