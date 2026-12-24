"use client";

import { useReducer, useState, type FormEvent } from "react";

import { TemplateComposer } from "@/components/templates/template-composer";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import {
  createReplyDraft,
  reduceReplyDraft,
  type ReplyDraft,
  type ReplyDraftAction,
} from "@/lib/inbox/reply-draft";
import { replyHtmlToText } from "@/lib/inbox/reply-text";
import { hasTemplateBodyContent } from "@/lib/templates/body";

const GENERIC_ERROR = "Something went wrong. Try again.";

interface SentMessage {
  id: string;
  threadId: string;
  date: string;
  /** True when the server returned an earlier send instead of sending now. */
  replayed: boolean;
}

/** What the conversation pane renders for the optimistic sent message. */
export interface SentReplyBody {
  html: string;
  text: string;
}

interface ReplyComposerProps {
  threadId: string;
  /** The recipient's display name or email, for the label above the field. */
  recipientLabel: string | null;
  onSent: (message: SentMessage, body: SentReplyBody) => void;
  /** A 200 response the client could not parse, or an idempotent replay:
   *  refetch instead of keeping a draft that may already have been sent. */
  onSentUnknown: () => void;
  /** Refetch the conversation without discarding the draft or its token. */
  onRefresh: () => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readSentMessage(payload: unknown): SentMessage | null {
  if (!isRecord(payload) || !isRecord(payload.message)) return null;

  const { id, threadId, date } = payload.message;
  if (
    typeof id !== "string" ||
    typeof threadId !== "string" ||
    typeof date !== "string"
  ) {
    return null;
  }

  return { id, threadId, date, replayed: payload.message.replayed === true };
}

/**
 * A rich reply composer: the same body editor as the template/sequence
 * composer (bold, italic, underline, lists, links, images, uploads), without
 * a subject row or attribute tokens. The reply keeps the thread's subject.
 *
 * One idempotency token belongs to the draft, not the body text: editing keeps
 * it so a lost-response retry stays idempotent. Only a confirmed 200 or an
 * explicit "Start over" rotates it.
 */
export function ReplyComposer({
  threadId,
  recipientLabel,
  onSent,
  onSentUnknown,
  onRefresh,
}: ReplyComposerProps) {
  const [draft, dispatch] = useReducer(
    (state: ReplyDraft, action: ReplyDraftAction) =>
      reduceReplyDraft(state, action),
    undefined,
    () => createReplyDraft(crypto.randomUUID()),
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const html = draft.body;
  const canSend = hasTemplateBodyContent(html) && !sending;

  function handleBodyChange(value: string) {
    dispatch({ type: "edit", body: value });
  }

  function startOver() {
    dispatch({ type: "startOver", token: crypto.randomUUID() });
    setError(null);
    setErrorCode(null);
  }

  /** Reads the error body once for both the copy and the code-specific action. */
  async function showError(response: Response) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // Keep the fallback copy when the body is not JSON.
    }
    setErrorCode(
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : null,
    );
    setError(friendlyApiErrorPayload(payload));
  }

  async function submit() {
    if (!canSend) return;

    setSending(true);
    setError(null);
    setErrorCode(null);

    try {
      const response = await fetch(
        `/api/inbox/threads/${encodeURIComponent(threadId)}/reply`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            body: html,
            client_token: draft.token,
          }),
        },
      );

      if (!response.ok) {
        await showError(response);
        return;
      }

      // A 200 means the server accepted the reply. Parse in its own try so a
      // truncated or non-JSON body cannot fall through to the generic error
      // and keep the draft (which would invite a duplicate send).
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        dispatch({ type: "sent", token: crypto.randomUUID() });
        onSentUnknown();
        return;
      }

      const message = readSentMessage(payload);
      if (message === null) {
        dispatch({ type: "sent", token: crypto.randomUUID() });
        onSentUnknown();
        return;
      }

      dispatch({ type: "sent", token: crypto.randomUUID() });
      // An idempotent replay returns an earlier send, which may not match the
      // edited draft; refetch so the pane shows what Gmail actually has.
      if (message.replayed) {
        onSentUnknown();
        return;
      }
      onSent(message, { html, text: replyHtmlToText(html) });
    } catch {
      setError(GENERIC_ERROR);
      setErrorCode(null);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3"
    >
      <p className="text-xs text-muted-foreground">
        {recipientLabel === null ? "Reply" : `Reply to ${recipientLabel}`}
      </p>

      <TemplateComposer
        key={draft.resetKey}
        body={html}
        onBodyChange={handleBodyChange}
        showSubject={false}
        showAttributes={false}
        editorMinHeightClass="min-h-[160px]"
        disabled={sending}
      />

      {error !== null ? (
        <p
          role="alert"
          className="rounded-md border border-red-500/30 bg-red-500/15 px-3 py-2 text-sm text-red-300"
        >
          {error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        {errorCode === "reply_unknown" ? (
          <Button
            type="button"
            variant="ghost"
            onClick={onRefresh}
            disabled={sending}
          >
            Refresh conversation
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          onClick={startOver}
          disabled={sending || !hasTemplateBodyContent(html)}
        >
          Start over
        </Button>
        <Button type="submit" disabled={!canSend} aria-busy={sending}>
          {sending ? "Sending…" : "Send"}
        </Button>
      </div>
    </form>
  );
}
