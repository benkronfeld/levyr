"use client";

import { DemoLoading } from "@/components/demo/demo-loading";
import { TemplateEditor } from "@/components/templates/template-editor";
import { useDemoState } from "@/lib/demo/store";

export function DemoNewTemplatePage() {
  // The editor needs no data, but saving needs the fetch shim in place.
  if (useDemoState() === null) return <DemoLoading />;

  return (
    <div className="flex flex-col gap-4">
      <TemplateEditor mode="create" />
    </div>
  );
}
