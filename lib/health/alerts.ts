import "server-only";

import { env } from "@/lib/env";
import { sendMessage } from "@/lib/gmail/client";
import { buildMessage } from "@/lib/gmail/mime";
import { getMailboxAccess } from "@/lib/spike/access";
import {
  listUnresolvedErrors,
  markAlerted,
  resolveAppErrorsByKey,
} from "@/lib/supabase/app-errors";
import { listMailboxes } from "@/lib/supabase/mailboxes";

import { recordAppError } from "./record";
import { ALERT_CONFIRM_MS, ALERT_REPEAT_MS } from "./thresholds";
import type { AppError } from "./types";

/**
 * Emails the owner about open problems. The email is not a `messages` row, so
 * it has no pixel and counts toward no cap, and the poller reads it as our own
 * mail because it comes from a connected mailbox. Its text is fixed sentences,
 * codes, ids and app links only.
 */

export const ALERT_SUBJECT = "Levyr needs attention";
const FAILURE_KEY = "alert:alert_send_failed";
const MAX_LISTED = 20;

/** What may be emailed, and in which words. Stored messages are not used. */
function alertText(error: AppError): string | null {
  if (error.scope === "job") {
    return error.code === "tick_stale"
      ? "Sending has stopped running."
      : "Reply checking has stopped running.";
  }
  if (error.scope === "invariant") return "A safety check failed.";
  if (error.scope === "mailbox" && error.code === "mailbox_paused") {
    return "A mailbox is paused and needs to be reconnected.";
  }
  if (error.scope === "send" && error.code === "repeated_failures") {
    return "Several emails failed to send in the last hour.";
  }
  if (error.scope === "healthcheck") {
    return error.code === "stale"
      ? "The two-day checks have stopped running."
      : "A two-day check failed or needs attention.";
  }
  return null;
}

function isDue(error: AppError, now: Date): boolean {
  if (alertText(error) === null) return false;
  if (error.resolvedAt !== null || error.acknowledgedAt !== null) return false;
  if (
    error.scope === "invariant" &&
    now.getTime() - Date.parse(error.firstSeenAt) < ALERT_CONFIRM_MS
  ) {
    return false;
  }
  // A check stays open until the next run, so it is emailed once, not every
  // few hours.
  if (error.scope === "healthcheck" && error.code !== "stale") {
    return error.alertedAt === null;
  }
  return (
    error.alertedAt === null ||
    now.getTime() - Date.parse(error.alertedAt) >= ALERT_REPEAT_MS
  );
}

async function dueErrors(now: Date): Promise<AppError[]> {
  return (await listUnresolvedErrors(1_000)).filter((error) =>
    isDue(error, now),
  );
}

/** The app's own origin; links are left relative when it is not configured. */
export function appOrigin(): string {
  try {
    return new URL(env.googleRedirectUri()).origin;
  } catch {
    return env.pixelBaseUrl() ?? "";
  }
}

export function alertBody(errors: readonly AppError[], origin: string): string {
  const blocks = errors.slice(0, MAX_LISTED).map((error) => {
    const { sequenceId, recordId, mailboxId } = error.context;
    const path = sequenceId
      ? `/sequences/${sequenceId}/engagement`
      : "/settings/health";
    const id = recordId ?? mailboxId;
    return [
      alertText(error),
      `Code: ${error.code}${id ? ` (${id})` : ""}`,
      `First seen: ${error.firstSeenAt}`,
      `${origin}${path}`,
    ].join("\n");
  });
  if (errors.length > MAX_LISTED) {
    blocks.push(`And ${errors.length - MAX_LISTED} more.`);
  }
  blocks.push(`Health: ${origin}/settings/health`);
  return blocks.join("\n\n");
}

let inFlight = false;

/**
 * Sends one email covering everything due, from the first active mailbox that
 * works, and marks it alerted only once Gmail has accepted it.
 */
export async function sendPendingAlerts(now = new Date()): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  try {
    if ((await dueErrors(now)).length === 0) return;

    const owner = env.ownerEmail();
    const mailboxes = (await listMailboxes()).filter(
      (mailbox) => mailbox.status === "active",
    );

    for (const mailbox of mailboxes) {
      let accessToken: string;
      try {
        accessToken = (await getMailboxAccess(mailbox.id)).accessToken;
      } catch (error) {
        console.error(
          "alert mailbox access failed:",
          error instanceof Error ? error.name : "unknown error",
        );
        continue;
      }

      // Read again right before sending: the other job may have just sent it.
      const due = await dueErrors(now);
      if (due.length === 0) return;

      try {
        const { raw } = buildMessage({
          from: mailbox.address,
          to: owner,
          subject: ALERT_SUBJECT,
          body: alertBody(due, appOrigin()),
        });
        await sendMessage(accessToken, raw);
      } catch (error) {
        console.error(
          "alert send failed:",
          error instanceof Error ? error.name : "unknown error",
        );
        continue;
      }

      await markAlerted(due.map((error) => error.dedupeKey));
      await resolveAppErrorsByKey([FAILURE_KEY]);
      return;
    }

    await recordAppError({
      scope: "alert",
      code: "alert_send_failed",
      message: "An alert email could not be sent from any mailbox.",
    });
  } finally {
    inFlight = false;
  }
}
