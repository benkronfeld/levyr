/** What the chat says when the model cannot be reached. Pure and client-safe. */

export const AI_CONNECTION_FAILED = "AI connection failed.";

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
