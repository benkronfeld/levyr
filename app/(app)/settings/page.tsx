import type { Metadata } from "next";

import { signOut } from "@/lib/auth/actions";

export const metadata: Metadata = { title: "Settings" };

const SIGN_OUT_BUTTON =
  "inline-flex items-center justify-center rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

const SECTION_CARD = "mt-5 rounded-lg border border-gray-200 bg-white p-6";

export default function SettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <h1 className="text-xl font-medium tracking-tight text-black sm:text-2xl">Settings</h1>
      <p className="mt-1 text-sm text-gray-600">
        Manage mailbox connections and your sign-in session.
      </p>

      <section aria-labelledby="settings-mailboxes-heading" className={SECTION_CARD}>
        <h2
          id="settings-mailboxes-heading"
          className="text-sm font-medium text-black"
        >
          Mailboxes
        </h2>
        <p className="mt-1 text-sm text-gray-600">Arrives in M4.</p>
      </section>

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
