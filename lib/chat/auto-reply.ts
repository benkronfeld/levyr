/**
 * What the chat says by itself when the AI cannot answer. Shown only in the
 * browser: never sent to an API or saved. Pure and client-safe.
 */

import { CLIENT_NAMES, type ChoiceState, type ModelChoice } from "./models";

export const AI_CONNECTION_FAILED = "AI connection failed.";

/** The reply to a message the chosen model cannot take, or null when it can. */
export function autoReply(
  choice: ModelChoice,
  state: ChoiceState,
): string | null {
  if (choice === "demo") return null;
  if (state === "failed") return AI_CONNECTION_FAILED;
  if (state === "unconnected") {
    return `Connect ${CLIENT_NAMES[choice]} in Settings > Connections to chat with it.`;
  }
  return null;
}

/** API error codes that mean the in-app AI could not be reached at all. */
const AI_DOWN_CODES: ReadonlySet<unknown> = new Set([
  "chat_unavailable",
  "chat_unreachable",
  "chat_not_configured",
  "chat_key_rejected",
]);

export function isAiDown(payload: unknown): boolean {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    AI_DOWN_CODES.has(payload.error)
  );
}
