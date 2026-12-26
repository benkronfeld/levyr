"use client";

import { DemoLoading } from "@/components/demo/demo-loading";
import { DefaultsForm } from "@/components/settings/defaults-form";
import { useDemoState } from "@/lib/demo/store";

export function DemoDefaultsPage() {
  const state = useDemoState();

  if (state === null) return <DemoLoading />;

  return (
    <div className="mx-auto w-full max-w-3xl">
      <DefaultsForm settings={state.settings} />
    </div>
  );
}
