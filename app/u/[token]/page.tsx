import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Stop follow-ups",
  robots: { index: false },
};

/**
 * Mail already delivered carries `/u/...` links. There is no unsubscribe
 * feature, so this records nothing and says how to stop the follow-ups.
 */
export default function OptOutPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 px-6 text-center">
      <h1 className="text-lg font-semibold">This link is no longer in use</h1>
      <p className="text-sm text-muted-foreground">
        To stop further follow-ups, reply to the email you received.
      </p>
    </main>
  );
}
