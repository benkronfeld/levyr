import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Open-tracking repository. The pixel route is public, so these helpers read
 * and write with the service-role client and deliberately expose no secrets:
 * the message lookup returns only what the route needs to attribute the event.
 */

export interface TrackingMessage {
  id: string;
  enrollmentId: string;
  /** ISO timestamp, or null for a message that has not been sent. */
  sentAt: string | null;
}

export interface RecordOpenEventInput {
  messageId: string;
  enrollmentId: string;
  probableProxy: boolean;
}

interface TrackingMessageRecord {
  id: string;
  enrollment_id: string;
  sent_at: string | null;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

/**
 * Resolves a pixel token to the message it belongs to. Explicit columns only;
 * recipient and rendered content never leave the database.
 */
export async function getMessageByTrackingToken(
  token: string,
): Promise<TrackingMessage | null> {
  const { data, error } = await supabaseAdmin()
    .from("messages")
    .select("id,enrollment_id,sent_at")
    .eq("tracking_token", token)
    .maybeSingle();

  if (error) {
    throw repositoryError("getMessageByTrackingToken", error.message);
  }
  if (data === null) return null;

  const record = data as unknown as TrackingMessageRecord;
  return {
    id: record.id,
    enrollmentId: record.enrollment_id,
    sentAt: record.sent_at,
  };
}

/**
 * Records one `open` event. Tracking is a soft signal, so a failed insert is
 * swallowed: the pixel response must never depend on the database. The log line
 * intentionally carries no token, recipient, or message id.
 */
export async function recordOpenEvent(
  input: RecordOpenEventInput,
): Promise<void> {
  const { error } = await supabaseAdmin().from("events").insert({
    message_id: input.messageId,
    enrollment_id: input.enrollmentId,
    type: "open",
    probable_proxy: input.probableProxy,
  });

  if (error) {
    console.error(
      "recordOpenEvent failed:",
      typeof error.message === "string" ? "database_error" : "unknown_error",
    );
  }
}
