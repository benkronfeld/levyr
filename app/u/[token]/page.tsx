import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { isValidTrackingToken } from "@/lib/tracking/pixel";
import { getOptOutTarget } from "@/lib/supabase/optout";

import { unsubscribeAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false },
};

type PageProps = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * GET /u/<token> — the public opt-out page linked from sequence emails.
 *
 * The token resolves to one sent message; nothing else is exposed. Unsubscribing
 * is an explicit click, never a page load, so mail scanners that prefetch links
 * cannot opt a recipient out.
 */
export default async function OptOutPage({ params, searchParams }: PageProps) {
  const { token } = await params;
  const query = await searchParams;
  const failed = firstParam(query.error) !== undefined;

  // A database failure must not surface as a generic 500 to the recipient.
  let target: Awaited<ReturnType<typeof getOptOutTarget>> = null;
  let lookupFailed = false;
  if (isValidTrackingToken(token)) {
    try {
      target = await getOptOutTarget(token);
    } catch (error) {
      console.error(
        "opt-out lookup failed:",
        error instanceof Error ? error.name : "unknown error",
      );
      lookupFailed = true;
    }
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md">
        <h1 className="text-lg font-medium tracking-tight text-foreground">
          Unsubscribe
        </h1>

        {lookupFailed ? (
          <p role="alert" className="mt-2 text-sm text-muted-foreground">
            We could not check this unsubscribe link right now. Refresh the page
            to try again.
          </p>
        ) : target === null ? (
          <p className="mt-2 text-sm text-muted-foreground">
            This unsubscribe link is not valid. It may belong to an email that
            was never sent.
          </p>
        ) : failed ? (
          <>
            <p role="alert" className="mt-2 text-sm text-destructive">
              Something went wrong and you are not unsubscribed yet.
            </p>
            <form action={unsubscribeAction.bind(null, token)} className="mt-4">
              <Button type="submit" variant="brand">
                Try again
              </Button>
            </form>
          </>
        ) : target.alreadySuppressed ? (
          <p className="mt-2 text-sm text-muted-foreground">
            You are unsubscribed. No more emails will be sent to{" "}
            <span className="font-medium text-foreground">{target.email}</span>.
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              Stop emails from this sequence to{" "}
              <span className="font-medium text-foreground">{target.email}</span>?
            </p>
            <form action={unsubscribeAction.bind(null, token)} className="mt-4">
              <Button type="submit" variant="brand">
                Unsubscribe
              </Button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
