import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import type { SpikeSend } from "@/lib/gmail/types";

const COLUMNS =
  "id,mailbox_id,to_email,subject,rfc822_message_id,gmail_message_id,thread_id,status,error,reply_detected_at,reply_thread_id,bounce_detected_at,bounce_gmail_message_id,created_at";

/**
 * Written with status 'sending' BEFORE the Gmail call so a crash after the send
 * still leaves the RFC 822 Message-ID durable for reconciliation. Never resend
 * a row that already exists.
 */
export async function insertSpikeSend(input: {
  mailboxId: string;
  toEmail: string;
  subject: string;
  rfc822MessageId: string;
}): Promise<SpikeSend> {
  const { data, error } = await supabaseAdmin()
    .from("spike_sends")
    .insert({
      mailbox_id: input.mailboxId,
      to_email: input.toEmail,
      subject: input.subject,
      rfc822_message_id: input.rfc822MessageId,
      status: "sending",
    })
    .select(COLUMNS)
    .single();

  if (error) throw new Error(`insertSpikeSend failed: ${error.message}`);
  return data as unknown as SpikeSend;
}

export async function markSpikeSent(
  id: string,
  input: { gmailMessageId: string; threadId: string },
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("spike_sends")
    .update({
      status: "sent",
      gmail_message_id: input.gmailMessageId,
      thread_id: input.threadId,
    })
    .eq("id", id);

  if (error) throw new Error(`markSpikeSent failed: ${error.message}`);
}

export async function markSpikeFailed(id: string, error: string): Promise<void> {
  const { error: dbError } = await supabaseAdmin()
    .from("spike_sends")
    .update({ status: "failed", error })
    .eq("id", id);

  if (dbError) throw new Error(`markSpikeFailed failed: ${dbError.message}`);
}

export async function listSpikeSends(
  mailboxId?: string,
  limit = 25,
): Promise<SpikeSend[]> {
  let query = supabaseAdmin()
    .from("spike_sends")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (mailboxId) query = query.eq("mailbox_id", mailboxId);

  const { data, error } = await query;
  if (error) throw new Error(`listSpikeSends failed: ${error.message}`);
  return (data ?? []) as unknown as SpikeSend[];
}

export async function recordSpikeReply(
  id: string,
  input: { threadId: string; at?: string },
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("spike_sends")
    .update({
      reply_detected_at: input.at ?? new Date().toISOString(),
      reply_thread_id: input.threadId,
    })
    .eq("id", id);

  if (error) throw new Error(`recordSpikeReply failed: ${error.message}`);
}

export async function recordSpikeBounce(
  id: string,
  input: { gmailMessageId: string; at?: string },
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("spike_sends")
    .update({
      bounce_detected_at: input.at ?? new Date().toISOString(),
      bounce_gmail_message_id: input.gmailMessageId,
    })
    .eq("id", id);

  if (error) throw new Error(`recordSpikeBounce failed: ${error.message}`);
}
