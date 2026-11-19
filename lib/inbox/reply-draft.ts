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
  | { type: "sent"; token: string }
  | { type: "startOver"; token: string };

export function createReplyDraft(token: string): ReplyDraft {
  return { body: "", token, resetKey: 0 };
}

/**
 * Pure: the caller generates the fresh token and passes it on the action, so a
 * React Strict Mode double-invocation cannot produce two different tokens.
 */
export function reduceReplyDraft(
  draft: ReplyDraft,
  action: ReplyDraftAction,
): ReplyDraft {
  if (action.type === "edit") {
    return { ...draft, body: action.body };
  }

  return { body: "", token: action.token, resetKey: draft.resetKey + 1 };
}
