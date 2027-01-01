import "server-only";

import { foundNone } from "@/lib/chat/reply-guard";
import { lastRepliesReadAt, markRepliesRead } from "@/lib/supabase/mcp";

import { REPLY_LOCK_MS, type McpGrant } from "./types";

/**
 * The chatbox's reply guard, over MCP. Requests are separate here, so the lock
 * is stored: after a connection reads a reply, or web research on a contact,
 * it can change nothing for a while. It is per provider, so reconnecting does not clear it. Both halves
 * fail closed.
 */

export const LOCKED_MESSAGE = `Replies or web research were read on this connection in the last ${REPLY_LOCK_MS / 60_000} minutes, so no changes are allowed yet. Tell the owner what you would change; they can ask again later or make the change in Levyr.`;

const WITHHELD = { error: "That could not be returned right now." };

export async function isReplyLocked(
  grant: McpGrant,
  now: Date = new Date(),
): Promise<boolean> {
  try {
    const readAt = await lastRepliesReadAt(grant.provider);
    if (readAt === null) return false;
    // Written so that an unreadable date stays locked.
    return !(now.getTime() - Date.parse(readAt) >= REPLY_LOCK_MS);
  } catch {
    console.error("Failed to read the MCP reply lock");
    return true;
  }
}

/** The result to send back: the replies, only once the lock is saved. */
export async function lockBeforeReturning(
  grant: McpGrant,
  result: unknown,
): Promise<unknown> {
  if (foundNone(result)) return result;
  try {
    await markRepliesRead(grant.id);
    return result;
  } catch {
    console.error("Failed to save the MCP reply lock");
    return WITHHELD;
  }
}
