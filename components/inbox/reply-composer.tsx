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
import {
  resolveReplyRecipients,
  type ReplyChoice,
  type ReplyOptions,
  type ReplyRecipient,
  type ReplyRecipients,
} from "@/lib/inbox/recipients";
import { replyHtmlToText } from "@/lib/inbox/reply-text";
import { hasTemplateBodyContent } from "@/lib/templates/body";
import { cn } from "@/lib/utils";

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
  /** Who it went to; absent when the conversation offered no options. */
  recipients: ReplyRecipients | null;
}

interface ReplyComposerProps {
  threadId: string;
  /** The recipient's display name or email, for the label above the field. */
  recipientLabel: string | null;
  /** Who can be replied to, from the loaded conversation. */
  replyOptions: ReplyOptions | null;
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

function personLabel(person: ReplyRecipient): string {
  return person.name ?? person.email;
}

function addressLine(list: readonly ReplyRecipient[]): string {
  return list
    .map((person) =>
      person.name === null ? person.email : `${person.name} <${person.email}>`,
    )
    .join(", ");
}

/**
 * Reply, Reply all, and one button per other person, then the exact addresses
 * the chosen one sends to. The buttons appear only when more than one other
 * person is on the conversation.
 */
function RecipientPicker({
  options,
  choice,
  recipients,
  disabled,
  onChoose,
}: {
  options: ReplyOptions;
  choice: ReplyChoice;
  recipients: ReplyRecipients;
  disabled: boolean;
  onChoose: (choice: ReplyChoice) => void;
}) {
  const sender = options.reply.to.map((person) => person.email);
  const choices: { key: string; label: string; value: ReplyChoice }[] = [
    { key: "reply", label: "Reply", value: { mode: "reply" } },
    { key: "reply_all", label: "Reply all", value: { mode: "reply_all" } },
    ...options.participants
      // Reply already is "only the sender".
      .filter((person) => sender.length > 1 || person.email !== sender[0])
      .map((person) => ({
        key: `only:${person.email}`,
        label: `Only ${personLabel(person)}`,
        value: { mode: "only" as const, email: person.email },
      })),
  ];
  const selected =
    choice.mode === "only" ? `only:${choice.email}` : choice.mode;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {options.participants.length > 1 ? (
        <div
          role="group"
          aria-label="Reply to"
          className="equal-row gap-1.5"
        >
          {choices.map(({ key, label, value }) => (
            <button
              key={key}
              type="button"
              aria-pressed={selected === key}
              disabled={disabled}
              onClick={() => onChoose(value)}
              className={cn(
                "max-w-full truncate rounded-md border px-2.5 py-1 text-xs transition-colors disabled:opacity-50",
                selected === key
                  ? "border-brand/50 bg-brand/15 text-foreground"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <div aria-live="polite" className="text-xs break-words text-muted-foreground">
        <p>To: {addressLine(recipients.to)}</p>
        {recipients.cc.length > 0 ? (
          <p>Cc: {addressLine(recipients.cc)}</p>
        ) : null}
      </div>
    </div>
  );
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
  replyOptions,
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

  const [picked, setPicked] = useState<ReplyChoice>({ mode: "reply" });
  // A refresh can drop the chosen person; fall back to a plain Reply.
  const pickedRecipients =
    replyOptions === null
      ? null
      : resolveReplyRecipients(replyOptions, picked);
  const choice: ReplyChoice =
    pickedRecipients === null ? { mode: "reply" } : picked;
  const recipients = pickedRecipients ?? replyOptions?.reply ?? null;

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
    const code =
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : null;
    setErrorCode(code);
    setError(friendlyApiErrorPayload(payload));
    return code;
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
            recipients:
              recipients === null
                ? undefined
                : {
                    ...choice,
                    shown: {
                      to: recipients.to.map((person) => person.email),
                      cc: recipients.cc.map((person) => person.email),
                    },
                  },
          }),
        },
      );

      if (!response.ok) {
        // Nothing was sent. Show the new recipients and keep the draft.
        if ((await showError(response)) === "reply_recipients_changed") {
          onRefresh();
        }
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
      setPicked({ mode: "reply" });
      // An idempotent replay returns an earlier send, which may not match the
      // edited draft; refetch so the pane shows what Gmail actually has.
      if (message.replayed) {
        onSentUnknown();
        return;
      }
      onSent(message, { html, text: replyHtmlToText(html), recipients });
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
      className="flex flex-col gap-2"
    >
      {replyOptions === null || recipients === null ? (
        <p className="text-xs text-muted-foreground">
          {recipientLabel === null ? "Reply" : `Reply to ${recipientLabel}`}
        </p>
      ) : (
        <RecipientPicker
          options={replyOptions}
          choice={choice}
          recipients={recipients}
          disabled={sending}
          onChoose={setPicked}
        />
      )}

      <TemplateComposer
        key={draft.resetKey}
        body={html}
        onBodyChange={handleBodyChange}
        showSubject={false}
        showAttributes={false}
        editorMinHeightClass="min-h-[96px]"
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

      <div className="equal-row gap-2 self-end">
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
          size="sm"
          variant="ghost"
          onClick={startOver}
          disabled={sending || !hasTemplateBodyContent(html)}
        >
          Start over
        </Button>
        <Button type="submit" size="sm" disabled={!canSend} aria-busy={sending}>
          {sending ? "Sending…" : "Send"}
        </Button>
      </div>
    </form>
  );
}
