import type { Metadata } from "next";

import { DemoProfilePage } from "@/components/demo/settings/demo-profile";
import { MailboxesWorkspace } from "@/components/settings/mailboxes-workspace";
import { ProfileDetails } from "@/components/settings/profile-details";
import { ProfileDocuments } from "@/components/settings/profile-documents";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/actions";
import { requireOwner } from "@/lib/auth/current-user";
import { personInitials } from "@/lib/contacts/avatar";
import { isDemo } from "@/lib/demo/mode";
import { getAccount } from "@/lib/supabase/account";
import { listMailboxes } from "@/lib/supabase/mailboxes";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Profile" };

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
  const [mailboxes, account] = await Promise.all([
    listMailboxes(),
    getAccount(),
  ]);
  return { mailboxes, account, referenceNow: Date.now() };
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  if (isDemo()) return <DemoProfilePage />;

  const owner = await requireOwner();

  const params = await searchParams;
  const connected = firstParam(params.connected) ?? null;
  const errorCode = firstParam(params.error) ?? null;

  const { mailboxes, account, referenceNow } = await loadSettingsPageData();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 md:-mt-4">
      <div className="flex flex-col gap-4 pb-2">
        <div className="flex min-h-[3.0625rem] items-center gap-3 border-b border-border pb-3">
          <h1 className="text-lg font-medium tracking-tight text-foreground">
            Profile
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
                name={account.profile.full_name || owner.email}
                url={account.profile.photo ?? owner.avatarUrl ?? null}
              />
              Sign out
            </Button>
          </form>
        </div>

        {account.ready ? null : (
          <p role="status" className="text-sm text-amber-300">
            Profile storage is not set up yet. Apply the profile migration.
          </p>
        )}

        <ProfileDetails
          profile={account.profile}
          fallbackPhoto={owner.avatarUrl ?? null}
          email={owner.email}
          disabled={!account.ready}
        />
      </div>
      <MailboxesWorkspace
        mailboxes={mailboxes}
        connected={connected}
        errorCode={errorCode}
        referenceNow={referenceNow}
      />
      <ProfileDocuments
        documents={account.documents}
        filesDisabled={!account.ready}
      />
    </div>
  );
}
