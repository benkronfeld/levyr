import type { Metadata } from "next";

import { MailboxesWorkspace } from "@/components/settings/mailboxes-workspace";
import { signOut } from "@/lib/auth/actions";
import { requireOwner } from "@/lib/auth/current-user";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { getSettings } from "@/lib/supabase/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Mailboxes" };

const SIGN_OUT_BUTTON =
  "inline-flex items-center justify-center rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

const SECTION_CARD = "rounded-lg border border-gray-200 bg-white p-6";

type SettingsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Loaded outside the component so the render stays free of clock calls; the
 * timestamp is passed down so server and client agree on token ages.
 */
async function loadSettingsPageData() {
  const [mailboxes, settings] = await Promise.all([
    listMailboxes(),
    getSettings(),
  ]);
  return { mailboxes, settings, referenceNow: Date.now() };
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  await requireOwner();

  const params = await searchParams;
  const connected = firstParam(params.connected) ?? null;
  const errorCode = firstParam(params.error) ?? null;

  const { mailboxes, settings, referenceNow } = await loadSettingsPageData();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <MailboxesWorkspace
        mailboxes={mailboxes}
        defaultDailyCap={settings.default_daily_cap}
        connected={connected}
        errorCode={errorCode}
        referenceNow={referenceNow}
      />

      <section aria-labelledby="settings-account-heading" className={SECTION_CARD}>
        <h2 id="settings-account-heading" className="text-sm font-medium text-black">
          Account
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Signing out ends the session in this browser. You can sign back in with your
          owner email and password.
        </p>
        <form action={signOut} className="mt-4">
          <button type="submit" className={SIGN_OUT_BUTTON}>
            Sign out
          </button>
        </form>
      </section>
    </div>
  );
}
