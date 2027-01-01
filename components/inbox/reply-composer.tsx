"use client";

import { useCallback, useReducer, useRef, useState, type FormEvent } from "react";
import { ReplyAllIcon, ReplyIcon } from "lucide-react";

import { liftoff, SendRocket } from "@/components/common/send-rocket";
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

/** The nearest ancestor that scrolls, or the page itself. */
function scrollerOf(node: HTMLElement): Element {
  for (let at = node.parentElement; at !== null; at = at.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return document.scrollingElement ?? document.documentElement;
}

/**
 * Reply, and with more than one other person on the conversation, Reply all and
 * one button per person.
 */
function replyChoices(
  options: ReplyOptions,
): { key: string; label: string; value: ReplyChoice }[] {
  const reply = {
    key: "reply",
    label: "Reply",
    value: { mode: "reply" as const },
  };
  if (options.participants.length <= 1) return [reply];

  const sender = options.reply.to.map((person) => person.email);
  return [
    reply,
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
}

/** One line of who the open reply goes to, each address set apart. */
function AddressLine({
  label,
  people,
}: {
  label: string;
  people: readonly ReplyRecipient[];
}) {
  return (
    <p className="flex flex-wrap gap-x-5 gap-y-1">
      <span className="-mr-3.5">{label}</span>
      {people.map((person) => (
        <span key={person.email}>
          {person.name === null
            ? person.email
            : `${person.name} <${person.email}>`}
        </span>
      ))}
    </p>
  );
}

/**
 * A rich reply composer: the same body editor as the template/sequence
 * composer (bold, italic, underline, lists, links, images, uploads), without
 * a subject row or attribute tokens. The reply keeps the thread's subject.
 *
 * The conversation ends in the reply buttons; choosing one opens the composer.
 *
 * One idempotency token belongs to the draft, not the body text: editing keeps
 * it so a lost-response retry stays idempotent. Only a confirmed 200 rotates it.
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
  // Presses of Send since the composer was opened.
  const [flight, setFlight] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const [picked, setPicked] = useState<ReplyChoice>({ mode: "reply" });
  const [open, setOpen] = useState(false);
  // Where the page stood before the composer opened, for Cancel to return to.
  const before = useRef<{ scroller: Element; top: number } | null>(null);
  const reveal = useCallback((node: HTMLFormElement | null) => {
    if (node === null) return;
    // The editor mounts a moment after the form, so follow it as it grows.
    const grown = new ResizeObserver(() =>
      node.scrollIntoView({ block: "end", behavior: "smooth" }),
    );
    grown.observe(node);
    const settled = setTimeout(() => grown.disconnect(), 800);
    return () => {
      clearTimeout(settled);
      grown.disconnect();
    };
  }, []);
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
    setFlight((current) => current + 1);
    const flown = liftoff();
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

      // Let the rocket finish before the composer closes.
      await flown;

      // A 200 means the server accepted the reply. Parse in its own try so a
      // truncated or non-JSON body cannot fall through to the generic error
      // and keep the draft (which would invite a duplicate send).
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        dispatch({ type: "sent", token: crypto.randomUUID() });
        setOpen(false);
        onSentUnknown();
        return;
      }

      const message = readSentMessage(payload);
      if (message === null) {
        dispatch({ type: "sent", token: crypto.randomUUID() });
        setOpen(false);
        onSentUnknown();
        return;
      }

      dispatch({ type: "sent", token: crypto.randomUUID() });
      setPicked({ mode: "reply" });
      setOpen(false);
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

  /** Back to the reply buttons. The draft and its token are kept. */
  function cancel() {
    setOpen(false);
    setError(null);
    setErrorCode(null);
    const stood = before.current;
    if (stood === null) return;
    // After the composer has gone.
    requestAnimationFrame(() =>
      stood.scroller.scrollTo({ top: stood.top, behavior: "smooth" }),
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit();
  }

  if (!open) {
    return (
      <div role="group" aria-label="Reply to" className="flex flex-wrap gap-2">
        {(replyOptions === null
          ? [{ key: "reply", label: "Reply", value: { mode: "reply" as const } }]
          : replyChoices(replyOptions)
        ).map(({ key, label, value }) => {
          const Icon = key === "reply_all" ? ReplyAllIcon : ReplyIcon;
          return (
            <Button
              key={key}
              type="button"
              variant="outline"
              className="max-w-full rounded-full px-4"
              onClick={(event) => {
                const scroller = scrollerOf(event.currentTarget);
                before.current = { scroller, top: scroller.scrollTop };
                setPicked(value);
                setFlight(0);
                setOpen(true);
              }}
            >
              <Icon aria-hidden="true" />
              <span className="truncate">{label}</span>
            </Button>
          );
        })}
      </div>
    );
  }

  return (
    <form
      ref={reveal}
      onSubmit={handleSubmit}
      className="flex flex-col gap-2"
    >
      {recipients === null ? (
        <p className="text-xs text-muted-foreground">
          {recipientLabel === null ? "Reply" : `Reply to ${recipientLabel}`}
        </p>
      ) : (
        <div
          aria-live="polite"
          className="flex flex-wrap gap-x-5 gap-y-1 text-xs break-words text-muted-foreground"
        >
          <AddressLine label="To:" people={recipients.to} />
          {recipients.cc.length > 0 ? (
            <AddressLine label="Cc:" people={recipients.cc} />
          ) : null}
        </div>
      )}

      <TemplateComposer
        key={draft.resetKey}
        body={html}
        onBodyChange={handleBodyChange}
        showSubject={false}
        showAttributes={false}
        editorMinHeightClass="min-h-[220px]"
        disabled={sending}
      />

      {error !== null ? (
        <p
          role="alert"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <div className="flex gap-2 self-end">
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
          variant="outline"
          size="sm"
          className="px-2.5"
          disabled={sending}
          onClick={cancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={!canSend}
          aria-busy={sending}
          className={cn("px-2.5", sending && "disabled:opacity-100")}
        >
          <SendRocket flight={flight} />
          {/* One label, so the button is no wider than it needs to be. */}
          Send
        </Button>
      </div>
    </form>
  );
}
