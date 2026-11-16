import type { Metadata } from "next";

import { DefaultsForm } from "@/components/settings/defaults-form";
import { requireOwner } from "@/lib/auth/current-user";
import { getSettings } from "@/lib/supabase/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Defaults" };

export default async function DefaultsPage() {
  await requireOwner();

  const settings = await getSettings();

  return (
    <div className="mx-auto w-full max-w-3xl">
      <DefaultsForm settings={settings} />
    </div>
  );
}
