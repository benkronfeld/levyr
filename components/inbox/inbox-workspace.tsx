"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { useInboxUnread } from "@/components/app-shell/inbox-unread";
import { SequenceFilter } from "@/components/sequences/sequence-filter";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import type {
  ReplyOptions,
  ReplyRecipient,
  ReplyRecipients,
} from "@/lib/inbox/recipients";
import type {
  InboxReplyRow,
  InboxSequenceOption,
  ThreadMessageView,
  ThreadRecipient,
  ThreadView as ThreadViewData,
} from "@/lib/inbox/types";

import { ReplyComposer, type SentReplyBody } from "./reply-composer";
import { displayName } from "./format";
import { ReplyList } from "./reply-list";
import { ThreadView } from "./thread-view";

const GENERIC_ERROR = "Something went wrong. Try again.";

/** The breakpoint where the thread pane is side-by-side with the list. */
const DESKTOP_QUERY = "(min-width: 768px)";

function subscribeToDesktop(onChange: () => void): () => void {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getDesktopSnapshot(): boolean {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

/** The server has no viewport; rendering narrow first keeps hydration stable. */
function getDesktopServerSnapshot(): boolean {
  return false;
}

type ThreadResult =
  | { threadId: string; status: "ready"; view: ThreadViewData }
  | { threadId: string; status: "error"; error: string };

interface InboxWorkspaceProps {
  replies: InboxReplyRow[];
  sequences: InboxSequenceOption[];
  activeSequenceId: string | null;
  /** Server `Date.now()` so relative times hydrate identically. */
  referenceNow: number;
  /** The owner's timezone from Settings > Defaults. */
  timeZone: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readPeople(value: unknown): ReplyRecipient[] | null {
  if (!Array.isArray(value)) return null;

  const people: ReplyRecipient[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.email !== "string") return null;
    people.push({
      name: typeof item.name === "string" ? item.name : null,
      email: item.email,
    });
  }
  return people;
}

function readRecipients(value: unknown): ReplyRecipients | null {
  if (!isRecord(value)) return null;
  const to = readPeople(value.to);
  const cc = readPeople(value.cc);
  return to === null || cc === null ? null : { to, cc };
}

function readReplyOptions(value: unknown): ReplyOptions | null {
  if (!isRecord(value)) return null;
  const reply = readRecipients(value.reply);
  const replyAll = readRecipients(value.replyAll);
  const participants = readPeople(value.participants);
  return reply === null || replyAll === null || participants === null
    ? null
    : { reply, replyAll, participants };
}

function readThreadView(value: unknown): ThreadViewData | null {
  if (
    !isRecord(value) ||
    typeof value.threadId !== "string" ||
    typeof value.subject !== "string" ||
    typeof value.mailboxAddress !== "string" ||
    !Array.isArray(value.messages)
  ) {
    return null;
  }

  const messages: ThreadMessageView[] = [];
  for (const item of value.messages) {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.from !== "string" ||
      typeof item.to !== "string" ||
      typeof item.subject !== "string" ||
      typeof item.date !== "string"
    ) {
      return null;
    }

    messages.push({
      id: item.id,
      from: item.from,
      fromEmail: typeof item.fromEmail === "string" ? item.fromEmail : null,
      to: item.to,
      cc: typeof item.cc === "string" ? item.cc : "",
      subject: item.subject,
      date: item.date,
      text: typeof item.text === "string" ? item.text : null,
      html: typeof item.html === "string" ? item.html : null,
      isOwn: item.isOwn === true,
    });
  }

  let recipient: ThreadRecipient | null = null;
  if (value.recipient !== null && value.recipient !== undefined) {
    if (
      !isRecord(value.recipient) ||
      typeof value.recipient.email !== "string"
    ) {
      return null;
    }
    recipient = {
      name:
        typeof value.recipient.name === "string" ? value.recipient.name : null,
      email: value.recipient.email,
    };
  }

  return {
    threadId: value.threadId,
    subject: value.subject,
    mailboxAddress: value.mailboxAddress,
    recipient,
    replyOptions: readReplyOptions(value.replyOptions),
    messages,
  };
}

/** Drops a leading `Re:`/`Fwd:` chain; may return an empty base subject. */
function stripReplyPrefix(subject: string): string {
  return subject.replace(/^\s*((re|fwd)\s*:\s*)+/i, "").trim();
}

export function InboxWorkspace({
  replies: allReplies,
  sequences,
  activeSequenceId,
  referenceNow,
  timeZone,
}: InboxWorkspaceProps) {
  // `pickedId` is only the reader's explicit choice. The effective selection
  // is derived below so a filtered-away row clears itself without an effect,
  // and desktop gets a first row without a mount-time state write.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [result, setResult] = useState<ThreadResult | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  // Per-thread read cutoffs (milliseconds), so a row stops showing as unread
  // without waiting for a page reload. A newer reply is later than the cutoff
  // and still shows as unread.
  const [readThreadCutoffs, setReadThreadCutoffs] = useState<
    ReadonlyMap<string, number>
  >(() => new Map());
  const { setCount: setUnreadCount } = useInboxUnread();
  const [unreadThreadIds, setUnreadThreadIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Delete time per thread; a later reply shows the conversation again.
  const [deletedAt, setDeletedAt] = useState<ReadonlyMap<string, number>>(
    () => new Map(),
  );
  const [pendingDelete, setPendingDelete] = useState<InboxReplyRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // A thread just marked unread must not be re-read by a refetch of it.
  const keepUnreadRef = useRef<string | null>(null);
  const replies = allReplies.filter((reply) => {
    const cutoff = deletedAt.get(reply.threadId);
    return cutoff === undefined || Date.parse(reply.occurredAt) > cutoff;
  });
  // The last successfully loaded view, so a failed refetch of the thread on
  // screen keeps it (and the composer's draft/token) mounted.
  const readyViewRef = useRef<{ threadId: string; view: ThreadViewData } | null>(
    null,
  );
  const isDesktop = useSyncExternalStore(
    subscribeToDesktop,
    getDesktopSnapshot,
    getDesktopServerSnapshot,
  );

  const pickedStillExists =
    pickedId !== null && replies.some((reply) => reply.id === pickedId);
  // Desktop always shows a conversation, falling back to the newest reply when
  // a filter change removes the current pick; mobile waits for a tap.
  const selectedId = pickedStillExists
    ? pickedId
    : isDesktop
      ? (replies[0]?.id ?? null)
      : null;

  const selectedReply =
    selectedId === null
      ? null
      : (replies.find((reply) => reply.id === selectedId) ?? null);
  const selectedThreadId = selectedReply?.threadId ?? null;
  // The newest event time for this thread in the list; stable across picking
  // a different row in the same conversation, so opening rows does not
  // refetch the thread. Uses the server clock the unread rule compares.
  let newestReplyMs: number | null = null;
  for (const reply of replies) {
    if (reply.threadId !== selectedThreadId) continue;
    const parsed = Date.parse(reply.occurredAt);
    if (Number.isFinite(parsed) && (newestReplyMs === null || parsed > newestReplyMs)) {
      newestReplyMs = parsed;
    }
  }

  // Opening (or refreshing) a conversation marks it read: the response carries
  // the new badge count, and the local cutoff clears the row immediately.
  const markThreadRead = useCallback(
    (threadId: string, eventTimeMs: number | null) => {
      const bumpCutoff = (cutoff: number) => {
        setReadThreadCutoffs((current) => {
          const previous = current.get(threadId);
          if (previous !== undefined && previous >= cutoff) return current;
          const next = new Map(current);
          next.set(threadId, cutoff);
          return next;
        });
      };

      setUnreadThreadIds((current) => {
        if (!current.has(threadId)) return current;
        const next = new Set(current);
        next.delete(threadId);
        return next;
      });

      // Provisional cutoff from the thread's newest event time (the server
      // clock the unread rule uses), replaced below by the server's read_at.
      bumpCutoff(
        eventTimeMs !== null && Number.isFinite(eventTimeMs)
          ? eventTimeMs
          : Date.now(),
      );

      void (async () => {
        try {
          const response = await fetch(
            `/api/inbox/threads/${encodeURIComponent(threadId)}/read`,
            { method: "POST", headers: { Accept: "application/json" } },
          );
          if (!response.ok) return;

          const value: unknown = await response.json();
          if (!isRecord(value)) return;
          if (typeof value.count === "number") {
            setUnreadCount(value.count);
          }
          if (typeof value.read_at === "string") {
            const parsed = Date.parse(value.read_at);
            if (Number.isFinite(parsed)) bumpCutoff(parsed);
          }
        } catch {
          // The nav badge catches up on its next poll.
        }
      })();
    },
    [setUnreadCount],
  );

  // Fetch the conversation whenever the selected thread changes. The cancel
  // flag plus the AbortController keep a slow earlier request from overwriting
  // a newer one (Strict Mode also double-invokes this effect). Results are
  // tagged with their thread id, so a mismatch reads as "loading".
  useEffect(() => {
    if (selectedThreadId === null) return;

    const controller = new AbortController();
    let cancelled = false;

    if (readyViewRef.current?.threadId !== selectedThreadId) {
      // A view for another thread cannot stand in for this one; a failed load
      // must fall through to the normal error + Retry state.
      readyViewRef.current = null;
      setRefreshError(null);
    }

    const fail = (error: string) => {
      if (cancelled) return;
      // A failed refetch of the thread already on screen must not unmount the
      // composer: keep the ready view so its draft and idempotency token live.
      if (readyViewRef.current?.threadId === selectedThreadId) {
        setRefreshError(error);
        return;
      }
      setResult({ threadId: selectedThreadId, status: "error", error });
    };

    void (async () => {
      try {
        const response = await fetch(
          `/api/inbox/threads/${encodeURIComponent(selectedThreadId)}`,
          { headers: { Accept: "application/json" }, signal: controller.signal },
        );
        if (cancelled) return;

        if (!response.ok) {
          fail(await friendlyApiErrorResponse(response));
          return;
        }

        const view = readThreadView(await response.json());
        if (cancelled) return;

        if (view === null) {
          fail(GENERIC_ERROR);
          return;
        }

        readyViewRef.current = { threadId: selectedThreadId, view };
        setRefreshError(null);
        setResult({ threadId: selectedThreadId, status: "ready", view });
        if (keepUnreadRef.current !== selectedThreadId) {
          markThreadRead(selectedThreadId, newestReplyMs);
        }
      } catch {
        if (cancelled || controller.signal.aborted) return;
        fail(GENERIC_ERROR);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedThreadId, newestReplyMs, retryToken, markThreadRead]);

  const currentResult =
    result !== null && result.threadId === selectedThreadId ? result : null;
  const threadStatus =
    selectedThreadId === null
      ? "idle"
      : currentResult === null
        ? "loading"
        : currentResult.status;
  const threadView =
    currentResult?.status === "ready" ? currentResult.view : null;
  const threadError =
    currentResult?.status === "error" ? currentResult.error : null;

  const handleRetry = useCallback(() => {
    readyViewRef.current = null;
    setRefreshError(null);
    setResult(null);
    setRetryToken((token) => token + 1);
  }, []);

  // Keeps the current view (and the composer's draft/token) while the
  // conversation refetches, so an unconfirmed reply can be checked in place.
  const handleRefresh = useCallback(() => {
    setRefreshError(null);
    setRetryToken((token) => token + 1);
  }, []);

  // Append the sent message locally instead of re-fetching Gmail. The returned
  // id/date come from the API; the rest mirrors what the server just wrote.
  const handleSent = useCallback(
    (
      message: { id: string; threadId: string; date: string },
      body: SentReplyBody,
    ) => {
      setRefreshError(null);
      setResult((current) => {
        if (current === null || current.status !== "ready") return current;
        if (current.threadId !== message.threadId) return current;

        const view = current.view;
        // An idempotent replay can return the same recorded message; never
        // append a duplicate row (or duplicate React key).
        if (view.messages.some((existing) => existing.id === message.id)) {
          return current;
        }

        const base = stripReplyPrefix(view.subject);
        const sent: ThreadMessageView = {
          id: message.id,
          from: view.mailboxAddress,
          fromEmail: view.mailboxAddress,
          to:
            body.recipients?.to.map((person) => person.email).join(", ") ??
            view.recipient?.email ??
            "",
          cc: body.recipients?.cc.map((person) => person.email).join(", ") ?? "",
          subject: base === "" ? "Re:" : `Re: ${base}`,
          date: message.date,
          text: body.text,
          html: body.html,
          isOwn: true,
        };

        return {
          threadId: current.threadId,
          status: "ready",
          view: { ...view, messages: [...view.messages, sent] },
        };
      });
    },
    [],
  );

  // Sends a list action and applies the badge count it returns.
  const changeThread = useCallback(
    async (path: string, method: "POST" | "DELETE") => {
      setActionError(null);
      try {
        const response = await fetch(`/api/inbox/threads/${path}`, {
          method,
          headers: { Accept: "application/json" },
        });
        if (!response.ok) {
          setActionError(await friendlyApiErrorResponse(response));
          return false;
        }
        const value: unknown = await response.json();
        if (isRecord(value) && typeof value.count === "number") {
          setUnreadCount(value.count);
        }
        return true;
      } catch {
        setActionError(GENERIC_ERROR);
        return false;
      }
    },
    [setUnreadCount],
  );

  async function handleMarkUnread(threadId: string) {
    keepUnreadRef.current = threadId;
    if (!(await changeThread(`${encodeURIComponent(threadId)}/unread`, "POST"))) {
      return;
    }
    setUnreadThreadIds((current) => new Set(current).add(threadId));
  }

  async function handleDelete(reply: InboxReplyRow) {
    setDeleting(true);
    const path = `${encodeURIComponent(reply.threadId)}?through=${encodeURIComponent(reply.occurredAt)}`;
    if (await changeThread(path, "DELETE")) {
      const cutoff = Date.parse(reply.occurredAt);
      setDeletedAt((current) => new Map(current).set(reply.threadId, cutoff));
    }
    setDeleting(false);
    setPendingDelete(null);
  }

  // Opening a row reads it, including the one already on screen.
  function handleSelect(id: string) {
    const threadId = replies.find((reply) => reply.id === id)?.threadId;
    keepUnreadRef.current = null;
    setPickedId(id);
    if (threadId !== undefined && threadId === threadView?.threadId) {
      markThreadRead(threadId, newestReplyMs);
    }
  }

  const recipientLabel =
    threadView?.recipient?.name ?? threadView?.recipient?.email ?? null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-[3.0625rem] border-b border-border pb-3">
        <h1 className="text-lg font-medium tracking-tight text-foreground">Inbox</h1>
        <div className="ml-auto">
          <SequenceFilter
            sequences={sequences}
            value={activeSequenceId}
            label="Filter by signal"
          />
        </div>
      </div>

      {actionError !== null ? (
        <div
          role="alert"
          className="rounded-md border border-red-500/30 bg-red-500/15 px-3 py-2 text-sm text-red-300"
        >
          {actionError}
        </div>
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
        title="Delete this conversation?"
        description={`It leaves this Inbox but stays in Gmail. A new reply from ${pendingDelete === null ? "them" : displayName(pendingDelete)} brings it back.`}
        confirmLabel="Delete"
        destructive
        pending={deleting}
        onConfirm={() => {
          if (pendingDelete !== null) void handleDelete(pendingDelete);
        }}
      />

      {replies.length === 0 ? (
        <EmptyState title="No replies yet" />
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-[22rem_minmax(0,1fr)]">
          <ReplyList
            replies={replies}
            selectedId={selectedId}
            onSelect={handleSelect}
            unreadThreadIds={unreadThreadIds}
            onMarkUnread={(threadId) => void handleMarkUnread(threadId)}
            onDelete={setPendingDelete}
            referenceNow={referenceNow}
            timeZone={timeZone}
            readThreadCutoffs={readThreadCutoffs}
          />

          <div className="flex min-w-0 flex-col gap-3">
            {selectedReply === null ? (
              // Mobile has no room for a second pane until a reply is picked.
              <div className="hidden md:block">
                <EmptyState title="Select a reply to read the conversation." />
              </div>
            ) : (
              <>
                {refreshError !== null ? (
                  <div
                    role="alert"
                    className="rounded-md border border-red-500/30 bg-red-500/15 px-3 py-2 text-sm text-red-300"
                  >
                    {refreshError} Your draft is still here.
                  </div>
                ) : null}
                <ThreadView
                  status={threadStatus}
                  view={threadView}
                  error={threadError}
                  timeZone={timeZone}
                  onRetry={handleRetry}
                />
                {threadView !== null ? (
                  <ReplyComposer
                    key={threadView.threadId}
                    threadId={threadView.threadId}
                    recipientLabel={recipientLabel}
                    replyOptions={threadView.replyOptions ?? null}
                    onSent={handleSent}
                    onSentUnknown={handleRetry}
                    onRefresh={handleRefresh}
                  />
                ) : null}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
