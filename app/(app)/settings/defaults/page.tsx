import type { Metadata } from "next";

import { DemoDefaultsPage } from "@/components/demo/settings/demo-defaults";
import { DefaultsForm } from "@/components/settings/defaults-form";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { getSettings } from "@/lib/supabase/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Defaults" };

export default async function DefaultsPage() {
  if (isDemo()) return <DemoDefaultsPage />;

  await requireOwner();

  const settings = await getSettings();

  return (
    <div className="mx-auto w-full max-w-3xl">
      <DefaultsForm settings={settings} />
    </div>
  );
}
