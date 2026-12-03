import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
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
    signature: mailbox.signature,
    history_id: mailbox.history_id,
    next_send_not_before: mailbox.next_send_not_before,
    token_issued_at: mailbox.token_issued_at,
    created_at: mailbox.created_at,
  };
}

export async function GET(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    const mailboxes = (await listMailboxes()).map(toPublic);
    return json({ mailboxes });
  } catch (error) {
    console.error(
      "GET /api/mailboxes failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("mailbox_list_failed", 500);
  }
}
