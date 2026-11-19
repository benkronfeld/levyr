/**
 * Pure idempotency-token lifecycle for the Inbox reply composer.
 *
 * One token identifies one send attempt for the life of the draft. Editing the
 * body must NOT rotate it: a lost response followed by an edit and a retry is
 * still the same attempt and must remain idempotent. Only a confirmed send or
 * an explicit "Start over" rotates the token.
 */

export interface ReplyDraft {
  body: string;
  token: string;
  /** Bumped when the editor must remount (confirmed send or Start over). */
  resetKey: number;
}

export type ReplyDraftAction =
  | { type: "edit"; body: string }
  | { type: "sent" }
  | { type: "startOver" };

export function createReplyDraft(token: string): ReplyDraft {
  return { body: "", token, resetKey: 0 };
}

export function reduceReplyDraft(
  draft: ReplyDraft,
  action: ReplyDraftAction,
  nextToken: string,
): ReplyDraft {
  if (action.type === "edit") {
    return { ...draft, body: action.body };
  }

  return { body: "", token: nextToken, resetKey: draft.resetKey + 1 };
}
