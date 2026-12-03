import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/supabase/settings";
import type { Mailbox, MailboxPublic, MailboxStatus } from "@/lib/gmail/types";

const PUBLIC_COLUMNS =
  "id,address,status,daily_cap,signature,history_id,next_send_not_before,token_issued_at,created_at";
const FULL_COLUMNS = `${PUBLIC_COLUMNS},refresh_token_enc`;

/** All mailboxes without secrets. Safe to render. */
export async function listMailboxes(): Promise<MailboxPublic[]> {
  const { data, error } = await supabaseAdmin()
    .from("mailboxes")
    .select(PUBLIC_COLUMNS)
    .order("created_at", { ascending: true });

  if (error) throw new Error(`listMailboxes failed: ${error.message}`);
  return (data ?? []) as unknown as MailboxPublic[];
}

/** Server-only: includes the encrypted refresh token. */
export async function getMailbox(id: string): Promise<Mailbox | null> {
  const { data, error } = await supabaseAdmin()
    .from("mailboxes")
    .select(FULL_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`getMailbox failed: ${error.message}`);
  return (data as unknown as Mailbox | null) ?? null;
}

/**
 * Inserts a newly connected mailbox, or refreshes an existing connection.
 * Never changes an existing mailbox's daily_cap, created_at, or
 * next_send_not_before; a brand-new row starts at `settings.default_daily_cap`.
 * An existing history_id is preserved so reconnecting does not skip events.
 */
export async function upsertMailboxFromOAuth(input: {
  address: string;
  refreshTokenEnc: string;
  historyId: string | null;
}): Promise<MailboxPublic> {
  const admin = supabaseAdmin();
  const now = new Date().toISOString();

  const { data: existing, error: findError } = await admin
    .from("mailboxes")
    .select("id,history_id")
    .eq("address", input.address)
    .maybeSingle<{ id: string; history_id: string | null }>();

  if (findError) {
    throw new Error(`upsertMailboxFromOAuth lookup failed: ${findError.message}`);
  }

  if (existing) {
    const { data, error } = await admin
      .from("mailboxes")
      .update({
        refresh_token_enc: input.refreshTokenEnc,
        status: "active",
        token_issued_at: now,
        history_id: existing.history_id ?? input.historyId,
      })
      .eq("id", existing.id)
      .select(PUBLIC_COLUMNS)
      .single();

    if (error) {
      throw new Error(`upsertMailboxFromOAuth update failed: ${error.message}`);
    }
    return data as unknown as MailboxPublic;
  }

  const { data, error } = await admin
    .from("mailboxes")
    .insert({
      address: input.address,
      refresh_token_enc: input.refreshTokenEnc,
      status: "active",
      history_id: input.historyId,
      token_issued_at: now,
      // A newly connected mailbox starts at the default cap; a reconnect above
      // only updates the token, so an existing cap is always preserved.
      daily_cap: (await getSettings()).default_daily_cap,
    })
    .select(PUBLIC_COLUMNS)
    .single();

  if (error) {
    throw new Error(`upsertMailboxFromOAuth insert failed: ${error.message}`);
  }
  return data as unknown as MailboxPublic;
}

/**
 * Updates a mailbox's editable settings (daily cap and/or signature). Returns
 * the updated public row, or null when the id does not exist.
 */
export async function updateMailbox(
  id: string,
  patch: { daily_cap?: number; signature?: string | null },
): Promise<MailboxPublic | null> {
  const { data, error } = await supabaseAdmin()
    .from("mailboxes")
    .update(patch)
    .eq("id", id)
    .select(PUBLIC_COLUMNS)
    .maybeSingle();

  if (error) throw new Error(`updateMailbox failed: ${error.message}`);
  return (data as unknown as MailboxPublic | null) ?? null;
}

/**
 * Soft-disconnects a mailbox: it stops sending and its pending gap is cleared.
 * The row and token stay so the address can be reconnected. Returns false when
 * the id does not exist.
 */
export async function disconnectMailbox(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("mailboxes")
    .update({ status: "disconnected", next_send_not_before: null })
    .eq("id", id)
    .select("id");

  if (error) throw new Error(`disconnectMailbox failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

export async function setMailboxStatus(
  id: string,
  status: MailboxStatus,
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("mailboxes")
    .update({ status })
    .eq("id", id);

  if (error) throw new Error(`setMailboxStatus failed: ${error.message}`);
}

/**
 * Compare-and-swap on the history cursor. Returns false when another request
 * advanced it first, so a slow check never rewinds the cursor.
 */
export async function updateHistoryIdIfCurrent(
  id: string,
  expected: string | null,
  next: string,
): Promise<boolean> {
  let query = supabaseAdmin()
    .from("mailboxes")
    .update({ history_id: next })
    .eq("id", id);

  query = expected === null ? query.is("history_id", null) : query.eq("history_id", expected);

  const { data, error } = await query.select("id");

  if (error) throw new Error(`updateHistoryIdIfCurrent failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** Lowercased addresses of every connected mailbox. */
export async function getMailboxAddressSet(): Promise<Set<string>> {
  const { data, error } = await supabaseAdmin()
    .from("mailboxes")
    .select("address");

  if (error) throw new Error(`getMailboxAddressSet failed: ${error.message}`);

  const rows = (data ?? []) as unknown as { address: string }[];
  return new Set(rows.map((row) => row.address.toLowerCase()));
}
