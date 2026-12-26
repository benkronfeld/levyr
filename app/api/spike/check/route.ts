import { NextResponse } from "next/server";

import { apiOwnerGate } from "@/lib/api/owner";
import { GmailApiError } from "@/lib/gmail/errors";
import { checkMailbox, MailboxCheckError } from "@/lib/spike/check-mailbox";
import { isSpikeUnlocked, lockedResponse } from "@/lib/spike/guard";
import { mailboxIdSchema } from "@/lib/spike/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * Manual "check now" used by the spike console. The same work runs
 * automatically from `/api/cron/poll` every five minutes.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const denied = await apiOwnerGate();
    if (denied !== null) return denied;

    if (!(await isSpikeUnlocked())) return lockedResponse();

    const parsed = mailboxIdSchema.safeParse({
      mailbox_id: new URL(request.url).searchParams.get("mailbox_id") ?? "",
    });
    if (!parsed.success) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400, headers: NO_STORE });
    }

    const result = await checkMailbox(parsed.data.mailbox_id);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof MailboxCheckError) {
      return NextResponse.json(
        { error: error.code, paused: error.paused },
        { status: error.status, headers: NO_STORE },
      );
    }

    // Never leak a raw Google/DB message to the browser.
    console.error(
      "GET /api/spike/check failed:",
      error instanceof GmailApiError
        ? `${error.name} status=${error.status} reason=${error.reason ?? "none"}`
        : error instanceof Error
          ? error.name
          : "unknown error",
    );
    return NextResponse.json({ error: "internal_error" }, { status: 500, headers: NO_STORE });
  }
}
