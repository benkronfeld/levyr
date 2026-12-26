"use client";

import { DemoLoading } from "@/components/demo/demo-loading";
import { TemplatesWorkspace } from "@/components/templates/templates-workspace";
import { templatesView } from "@/lib/demo/handlers/network";
import { useDemoState } from "@/lib/demo/store";

export function DemoTemplatesPage() {
  const state = useDemoState();
  if (state === null) return <DemoLoading />;

  return (
    <div className="flex flex-col gap-5">
      <TemplatesWorkspace templates={templatesView(state)} />
    </div>
  );
}
