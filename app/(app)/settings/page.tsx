import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { ConnectionsSection } from "@/components/settings/connections-section";
import { MailboxesWorkspace } from "@/components/settings/mailboxes-workspace";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/actions";
import { requireOwner } from "@/lib/auth/current-user";
import { personInitials } from "@/lib/contacts/avatar";
import { isDemo } from "@/lib/demo/mode";
import { getProfile } from "@/lib/supabase/account";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { getSettings } from "@/lib/supabase/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Connections" };

type SettingsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

/** The profile photo, over the owner's initials in case there is none. */
function AccountPhoto({ name, url }: { name: string; url: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-xs text-secondary-foreground"
    >
      {personInitials(name)}
      {url === null ? null : (
        // A plain img: it must send no referrer and needs no optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </span>
  );
}

/**
 * Loaded outside the component so the render stays free of clock calls; the
 * timestamp is passed down so server and client agree on token ages.
 */
async function loadSettingsPageData() {
  const [mailboxes, profile, { timezone }] = await Promise.all([
    listMailboxes(),
    getProfile(),
    getSettings(),
  ]);
  return { mailboxes, profile, timezone, referenceNow: Date.now() };
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  // The demo has no settings pages.
  if (isDemo()) notFound();

  const owner = await requireOwner();

  const params = await searchParams;
  const connected = firstParam(params.connected) ?? null;
  const errorCode = firstParam(params.error) ?? null;

  const { mailboxes, profile, timezone, referenceNow } =
    await loadSettingsPageData();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 md:-mt-4">
      <div className="flex min-h-[3.0625rem] items-center gap-3 border-b border-border pb-3">
        <h1 className="text-lg font-medium tracking-tight text-foreground">
          Connections
        </h1>
        <form action={signOut} className="ml-auto">
          <Button
            type="submit"
            variant="outline"
            className="pl-1.5"
            aria-label={`Sign out (signed in as ${owner.email})`}
            title={`Signed in as ${owner.email}`}
          >
            <AccountPhoto
              name={profile.full_name || owner.email}
              url={profile.photo ?? owner.avatarUrl ?? null}
            />
            Sign out
          </Button>
        </form>
      </div>
      <MailboxesWorkspace
        mailboxes={mailboxes}
        connected={connected}
        errorCode={errorCode}
        referenceNow={referenceNow}
      />
      <ConnectionsSection timeZone={timezone} />
    </div>
  );
}
