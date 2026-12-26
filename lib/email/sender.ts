import "server-only";

/**
 * The Gmail lookups that make a sent message read like one written in Gmail:
 * the display name in `From`, the time zone a reply attribution is written in,
 * and the message a reply quotes. Every lookup is best effort and returns null
 * or a fallback, so none of them can stop a send.
 */

import { extractBodies } from "@/lib/gmail/body";
import { getSenderName, getThread } from "@/lib/gmail/client";
import { parseAddress } from "@/lib/gmail/classify";
import { getSettings } from "@/lib/supabase/settings";

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown error";
}

export async function loadSenderName(accessToken: string, address: string): Promise<string | null> {
  try {
    return await getSenderName(accessToken, address);
  } catch (error) {
    console.error("sender name lookup failed:", errorName(error));
    return null;
  }
}

/** `Name <address>` as Gmail writes it, or the bare address without a name. */
export function formatFrom(name: string | null, address: string): string {
  const clean = name?.replace(/[\r\n]+/g, " ").trim() ?? "";
  if (clean === "") return address;
  if (!/^[\x20-\x7E]*$/.test(clean)) {
    return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?= <${address}>`;
  }
  const phrase = /[()<>[\]:;@\\,."]/.test(clean) ? `"${clean.replace(/["\\]/g, "\\$&")}"` : clean;
  return `${phrase} <${address}>`;
}

/** The owner's time zone from Settings > Defaults. */
export async function loadTimeZone(fallback = "UTC"): Promise<string> {
  try {
    return (await getSettings()).timezone || fallback;
  } catch (error) {
    console.error("time zone lookup failed:", errorName(error));
    return fallback;
  }
}

export interface ThreadMessageSource {
  fromName: string | null;
  fromEmail: string;
  date: Date;
  html: string | null;
  text: string | null;
}

/**
 * The thread message with this RFC 822 Message-ID, with its bodies; the newest
 * message when the id is unknown. Null when the thread cannot be read.
 */
export async function loadQuotedMessage(
  accessToken: string,
  threadId: string,
  rfc822MessageId: string | null,
): Promise<ThreadMessageSource | null> {
  try {
    const { messages } = await getThread(accessToken, threadId);
    const bare = (value: string | null | undefined) => (value ?? "").replace(/[<>\s]/g, "");
    const wanted = bare(rfc822MessageId);
    const message =
      messages.find((entry) => wanted !== "" && bare(entry.headers["message-id"]) === wanted) ??
      messages.at(-1);
    if (message === undefined) return null;

    const from = message.headers.from ?? "";
    const fromEmail = parseAddress(from);
    const date = new Date(message.headers.date ?? "");
    if (fromEmail === null || Number.isNaN(date.getTime())) return null;

    const name = from.includes("<") ? from.slice(0, from.indexOf("<")).replace(/"/g, "").trim() : "";
    return { fromName: name === "" ? null : name, fromEmail, date, ...extractBodies(message.payload) };
  } catch (error) {
    console.error("quoted message lookup failed:", errorName(error));
    return null;
  }
}
