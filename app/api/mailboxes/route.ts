import { NextResponse } from "next/server";

import { isSpikeUnlocked, lockedResponse } from "@/lib/spike/guard";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import type { MailboxPublic } from "@/lib/gmail/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Explicit serializer so refresh_token_enc (or any future secret column)
 * can never leak even if listMailboxes ever returns a wider row.
 */
function toPublic(mailbox: MailboxPublic): MailboxPublic {
  return {
    id: mailbox.id,
    address: mailbox.address,
    status: mailbox.status,
    daily_cap: mailbox.daily_cap,
    history_id: mailbox.history_id,
    token_issued_at: mailbox.token_issued_at,
    created_at: mailbox.created_at,
  };
}

export async function GET(): Promise<Response> {
  if (!(await isSpikeUnlocked())) return lockedResponse();

  try {
    const mailboxes = (await listMailboxes()).map(toPublic);
    return NextResponse.json(
      { mailboxes },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "GET /api/mailboxes failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return NextResponse.json(
      { error: "mailbox_list_failed" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
