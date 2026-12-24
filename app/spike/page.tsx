import type { Metadata } from "next";
import type { ReactNode } from "react";
import type { MailboxPublic, SpikeSend } from "@/lib/gmail/types";
import { isSpikeUnlocked } from "@/lib/spike/guard";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { listSpikeSends } from "@/lib/supabase/spike-sends";
import { Dashboard } from "./dashboard";
import { UnlockForm } from "./unlock-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Spike" };

const PAGE_NOTE =
  "Temporary console for the M0 Gmail spike. It will be replaced by the single-account login in M1.";

const ERROR_COPY: Record<string, string> = {
  access_denied: "Google sign-in was cancelled or access was denied.",
  admin_policy_enforced:
    "Google Workspace admin policy blocked the connection. Ask the workspace admin to allow the app.",
  no_refresh_token:
    "Google did not return a refresh token. Reconnect and approve offline access.",
  missing_scope:
    "The required Gmail scopes were not granted. Reconnect and approve all requested permissions.",
  invalid_grant: "Google rejected the stored grant. Reconnect the mailbox.",
  state_mismatch: "The OAuth state did not match. Start the connection again.",
  callback_failed: "The OAuth callback failed. Check the server logs and try again.",
  oauth_error: "Google returned an OAuth error. Try connecting again.",
  locked: "The console is locked. Enter the CRON_SECRET key to unlock it.",
};

type SpikePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

function errorText(code: string): string {
  const known = ERROR_COPY[code];
  if (known) return known;
  return `Connection failed: ${code.replace(/_/g, " ")}.`;
}

function InfoBanner({
  tone,
  children,
}: {
  tone: "success" | "error";
  children: ReactNode;
}) {
  const palette =
    tone === "success"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
      : "border-red-500/40 bg-red-500/15 text-red-300";

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-lg border px-4 py-3 text-sm ${palette}`}
    >
      {children}
    </div>
  );
}

interface SpikeData {
  mailboxes: MailboxPublic[];
  sends: SpikeSend[];
  referenceNow: number;
}

/** Loaded outside the component so the render stays free of clock calls. */
async function loadSpikeData(): Promise<SpikeData> {
  const [mailboxes, sends] = await Promise.all([
    listMailboxes(),
    listSpikeSends(undefined, 25),
  ]);
  return { mailboxes, sends, referenceNow: Date.now() };
}

export default async function SpikePage({ searchParams }: SpikePageProps) {
  const params = await searchParams;
  const connected = firstParam(params.connected);
  const errorCode = firstParam(params.error);

  const unlocked = await isSpikeUnlocked();

  let data: SpikeData | null = null;
  let loadError: string | null = null;

  if (unlocked) {
    try {
      data = await loadSpikeData();
    } catch (error) {
      loadError =
        error instanceof Error
          ? error.message
          : "Unknown error while loading spike data.";
    }
  }

  const showBanners = Boolean(connected || errorCode || loadError);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 text-foreground sm:px-6">
      <header className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight">
          Levyr — M0 Gmail spike
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{PAGE_NOTE}</p>
      </header>

      {showBanners ? (
        <div className="space-y-3">
          {connected ? (
            <InfoBanner tone="success">
              Mailbox connected: <span className="font-medium">{connected}</span>.
            </InfoBanner>
          ) : null}
          {errorCode ? <InfoBanner tone="error">{errorText(errorCode)}</InfoBanner> : null}
          {loadError ? (
            <InfoBanner tone="error">
              Could not load spike data: {loadError}. Reload the page or check the
              server logs.
            </InfoBanner>
          ) : null}
        </div>
      ) : null}

      <div className={showBanners ? "mt-6" : ""}>
        {!unlocked ? (
          <UnlockForm />
        ) : loadError || data === null ? null : (
          <Dashboard
            mailboxes={data.mailboxes}
            sends={data.sends}
            referenceNow={data.referenceNow}
          />
        )}
      </div>
    </main>
  );
}
