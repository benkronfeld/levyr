"use client";

import { useState, type FormEvent } from "react";

import { TemplateComposer } from "@/components/templates/template-composer";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { replyHtmlToText } from "@/lib/inbox/reply-text";
import { hasTemplateBodyContent } from "@/lib/templates/body";

const GENERIC_ERROR = "Something went wrong. Try again.";

interface SentMessage {
  id: string;
  threadId: string;
  date: string;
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
  /** A 200 response the client could not parse: refetch instead of keeping a
   *  draft that was already sent. */
  onSentUnknown: () => void;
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

  return { id, threadId, date };
}

/**
 * A rich reply composer: the same body editor as the template/sequence
 * composer (bold, italic, underline, lists, links, images, uploads), without
 * a subject row or attribute tokens. The reply keeps the thread's subject.
 */
export function ReplyComposer({
  threadId,
  recipientLabel,
  onSent,
  onSentUnknown,
}: ReplyComposerProps) {
  const [html, setHtml] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSend = hasTemplateBodyContent(html) && !sending;

  async function submit() {
    if (!canSend) return;

    setSending(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/inbox/threads/${encodeURIComponent(threadId)}/reply`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ body: html }),
        },
      );

      if (!response.ok) {
        setError(await friendlyApiErrorResponse(response));
        return;
      }

      const message = readSentMessage(await response.json());
      if (message === null) {
        // The server accepted the reply (HTTP 200); an unexpected response
        // shape must not keep the draft and invite a second send.
        setHtml("");
        onSentUnknown();
        return;
      }

      onSent(message, { html, text: replyHtmlToText(html) });
      setHtml("");
    } catch {
      setError(GENERIC_ERROR);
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
      className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-3"
    >
      <p className="text-xs text-gray-500">
        {recipientLabel === null ? "Reply" : `Reply to ${recipientLabel}`}
      </p>

      <TemplateComposer
        body={html}
        onBodyChange={setHtml}
        showSubject={false}
        showAttributes={false}
        editorMinHeightClass="min-h-[160px]"
        disabled={sending}
      />

      {error !== null ? (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={!canSend} aria-busy={sending}>
          {sending ? "Sending…" : "Send"}
        </Button>
      </div>
    </form>
  );
}
