import type { Metadata } from "next";

import { DemoMailboxesPage } from "@/components/demo/settings/demo-mailboxes";
import { MailboxesWorkspace } from "@/components/settings/mailboxes-workspace";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/actions";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { listMailboxes } from "@/lib/supabase/mailboxes";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Mailboxes" };

type SettingsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

/** The account's Google photo, over its initial in case there is none. */
function AccountPhoto({ email, url }: { email: string; url: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-xs text-secondary-foreground"
    >
      {email.charAt(0).toUpperCase()}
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
  const mailboxes = await listMailboxes();
  return { mailboxes, referenceNow: Date.now() };
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  if (isDemo()) return <DemoMailboxesPage />;

  const owner = await requireOwner();

  const params = await searchParams;
  const connected = firstParam(params.connected) ?? null;
  const errorCode = firstParam(params.error) ?? null;

  const { mailboxes, referenceNow } = await loadSettingsPageData();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <MailboxesWorkspace
        mailboxes={mailboxes}
        connected={connected}
        errorCode={errorCode}
        referenceNow={referenceNow}
        headerAction={
          <form action={signOut}>
            <Button
              type="submit"
              variant="outline"
              className="pl-1.5"
              aria-label={`Sign out (signed in as ${owner.email})`}
              title={`Signed in as ${owner.email}`}
            >
              <AccountPhoto email={owner.email} url={owner.avatarUrl ?? null} />
              Sign out
            </Button>
          </form>
        }
      />
    </div>
  );
}
