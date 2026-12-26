"use client";

import { LoadingWord } from "@/components/common/loading-word";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { ArrowUpIcon, CheckIcon } from "lucide-react";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ChatList } from "@/components/dashboard/chat-list";
import { rememberIntro } from "@/components/dashboard/intro";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import type { ChatSummary, StoredTurn } from "@/lib/chat/history";
import {
  CHAT_MAX_ANSWER_CHARS,
  CHAT_MAX_QUESTION_CHARS,
  CHAT_MAX_TURNS,
  type ChatResponse,
  type ChatTurn,
} from "@/lib/chat/schema";
import { nextSuggestions } from "@/lib/chat/suggestions";
import { cn } from "@/lib/utils";

const FAILED = "The question could not be answered. Try again.";

type Turn = ChatTurn & Partial<Omit<ChatResponse, "answer">>;

/** What the model is told about an earlier turn, changes included. */
function toRequestTurn({ role, content, actions }: Turn): ChatTurn {
  const done = actions?.length ? `\n[Done: ${actions.join("; ")}]` : "";
  return { role, content: (content + done).slice(0, CHAT_MAX_ANSWER_CHARS) };
}

const EXAMPLES = [
  "Find founder contacts New York",
  "Suggest five potential mentors",
  "Draft a follow-up email",
];

/** Shown one at a time until a conversation starts: request, question, repeat. */
const PLACEHOLDERS = [
  "Ask about your contacts",
  "Which replies do I still need to answer?",
  "Find founders in New York City",
  "Who should I follow up with?",
  "Show my signal stats",
  "Which companies are hiring interns?",
];

/**
 * Questions about Levyr's data. With `history`, each answered exchange is saved
 * and listed in the sidebar (the demo saves them in the visitor's tab).
 */
export function Chatbox({
  history = false,
  examples = EXAMPLES,
}: {
  history?: boolean;
  examples?: readonly string[];
}) {
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [chatId, setChatId] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [doomed, setDoomed] = useState<ChatSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  // Changes when the conversation is swapped, so messages do not carry over.
  const [conversation, setConversation] = useState(0);
  // The one answer that types itself out: the one just received.
  const [revealIndex, setRevealIndex] = useState<number | null>(null);
  // Only answered questions, so roles always alternate user, assistant.
  const [turns, setTurns] = useState<Turn[]>([]);
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    question: string;
    message: string;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const busyRef = useRef(false);
  const logRef = useRef<HTMLDivElement>(null);
  // Whether the conversation keeps up with new content.
  const followRef = useRef(true);

  /** Scrolling up stops the following; returning to the end resumes it. */
  const trackScroll = useCallback(() => {
    const log = logRef.current;
    if (!log) return;
    followRef.current =
      log.scrollHeight - log.scrollTop - log.clientHeight < 24;
  }, []);

  const scrollToEnd = useCallback(() => {
    const log = logRef.current;
    if (log && followRef.current) log.scrollTop = log.scrollHeight;
  }, []);

  useEffect(scrollToEnd, [turns, asking, failure, scrollToEnd]);

  useEffect(rememberIntro, []);

  useEffect(() => {
    if (!history) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/chats", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("list failed");
        const data = (await response.json()) as { chats: ChatSummary[] };
        // A chat saved while this was loading stays at the top.
        setChats((current) => [
          ...(current ?? []),
          ...data.chats.filter(
            (chat) => !current?.some((known) => known.id === chat.id),
          ),
        ]);
      } catch {
        if (!controller.signal.aborted) {
          setHistoryError("Saved chats could not be loaded.");
        }
      }
    })();
    return () => controller.abort();
  }, [history]);

  function showConversation(id: string | null, next: Turn[]) {
    followRef.current = true;
    setChatId(id);
    setTurns(next);
    setFailure(null);
    setRevealIndex(null);
    setHistoryError(null);
    setConversation((value) => value + 1);
  }

  async function openChat(id: string) {
    if (busyRef.current || id === chatId) return;
    busyRef.current = true;
    setLoadingChat(true);
    try {
      const response = await fetch(`/api/chats/${id}`);
      if (!response.ok) throw new Error("open failed");
      const data = (await response.json()) as { turns: StoredTurn[] };
      showConversation(id, data.turns);
    } catch {
      setHistoryError("That chat could not be opened.");
    } finally {
      busyRef.current = false;
      setLoadingChat(false);
    }
  }

  async function removeChat(chat: ChatSummary) {
    setDeleting(true);
    try {
      const response = await fetch(`/api/chats/${chat.id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("delete failed");
      setChats((current) =>
        (current ?? []).filter((item) => item.id !== chat.id),
      );
      if (chat.id === chatId) showConversation(null, []);
    } catch {
      setHistoryError("That chat could not be deleted.");
    } finally {
      setDeleting(false);
      setDoomed(null);
    }
  }

  // Grows the textbox with its text; its max height is set in CSS. An empty box
  // is left to CSS so that its shrinking can animate.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "";
    if (draft !== "") {
      textarea.style.height = `${textarea.scrollHeight}px`;
    }
    scrollToEnd();
  }, [draft, scrollToEnd]);

  async function ask(question: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    // Sending always brings the new message into view.
    followRef.current = true;
    setAsking(question);
    setFailure(null);

    const userTurn: ChatTurn = { role: "user", content: question };
    // Whole earlier exchanges plus the new question, within the request cap.
    const keep = Math.floor((CHAT_MAX_TURNS - 1) / 2) * 2;
    const messages = [...turns.slice(-keep).map(toRequestTurn), userTurn];

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, messages }),
      });
      if (!response.ok) {
        setFailure({
          question,
          message: await friendlyApiErrorResponse(response, FAILED),
        });
        return;
      }
      const { answer, actions, suggestions, chat } =
        (await response.json()) as ChatResponse;
      if (typeof answer !== "string" || answer === "") {
        setFailure({ question, message: FAILED });
        return;
      }
      setTurns((previous) => [
        ...previous,
        userTurn,
        {
          role: "assistant",
          content: answer.slice(0, CHAT_MAX_ANSWER_CHARS),
          actions,
          suggestions,
        },
      ]);
      setRevealIndex(turns.length + 1);
      if (chat) {
        setChatId(chat.id);
        setChats((current) => [
          chat,
          ...(current ?? []).filter((item) => item.id !== chat.id),
        ]);
        setHistoryError(null);
      } else if (history) {
        setHistoryError("The last answer was not saved.");
      }
      // The stats below may have changed.
      if (actions?.length) router.refresh();
    } catch {
      setFailure({ question, message: FAILED });
    } finally {
      busyRef.current = false;
      setAsking(null);
    }
  }

  function submit() {
    const question = draft.trim();
    if (question === "" || busyRef.current) return;
    setDraft("");
    void ask(question);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  const pendingQuestion = asking ?? failure?.question ?? null;
  const hasLog = turns.length > 0 || pendingQuestion !== null;

  return (
    <section
      aria-labelledby="chat-heading"
      data-started={hasLog || undefined}
      className={cn(
        "mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-4",
        // Centered until a conversation starts.
        !hasLog && "justify-center pb-24",
      )}
    >
      {/* Kept for screen readers once a conversation starts, so the log has the room. */}
      <h2
        id="chat-heading"
        className={cn(
          hasLog
            ? "sr-only"
            : "intro-rise text-center text-2xl font-medium tracking-tight sm:text-3xl",
        )}
        style={{ animationDelay: "90ms" }}
      >
        How can I help?
      </h2>

      {history ? (
        <>
          <SidebarSlot>
            <ChatList
              chats={chats}
              activeId={chatId}
              disabled={asking !== null || loadingChat}
              error={historyError}
              onNew={() => showConversation(null, [])}
              onSelect={(id) => void openChat(id)}
              onDelete={setDoomed}
            />
          </SidebarSlot>
          <ConfirmDialog
            open={doomed !== null}
            onOpenChange={(open) => {
              if (!open) setDoomed(null);
            }}
            title="Delete this chat?"
            description="The saved conversation is removed. Changes it made stay."
            confirmLabel="Delete"
            onConfirm={() => {
              if (doomed !== null) void removeChat(doomed);
            }}
            pending={deleting}
            destructive
          />
        </>
      ) : null}

      <div
        ref={logRef}
        onScroll={trackScroll}
        role="log"
        aria-live="polite"
        className={cn(
          hasLog && "min-h-40 flex-1 space-y-8 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        )}
      >
        {turns.map((turn, index) => (
          <div key={`${conversation}-${index}`} className="space-y-2">
            <Message
              role={turn.role}
              content={turn.content}
              reveal={index === revealIndex}
              onReveal={scrollToEnd}
            />
            {turn.actions?.length ? <Actions actions={turn.actions} /> : null}
          </div>
        ))}
        {pendingQuestion !== null ? (
          <Message role="user" content={pendingQuestion} />
        ) : null}
        {asking !== null ? <Thinking /> : null}
      </div>

      {failure !== null ? (
        <div
          role="alert"
          className="chat-rise flex flex-wrap items-center gap-3"
        >
          <p className="text-sm text-destructive">{failure.message}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void ask(failure.question)}
          >
            Retry
          </Button>
        </div>
      ) : null}

      <div className="intro-rise" style={{ animationDelay: "180ms" }}>
        <form
          onSubmit={handleSubmit}
          className={cn(
            "rounded-3xl border border-border bg-card transition-[padding,box-shadow,border-color] duration-300 focus-within:border-muted-foreground focus-within:shadow-[0_0_24px_rgba(255,255,255,0.08)]",
            // Once a conversation starts the box stays small.
            hasLog ? "flex items-end gap-2 p-2" : "p-3",
          )}
        >
          <div className="relative min-w-0 flex-1">
            {draft === "" ? (
              <CyclingPlaceholder
                // Restarts at the first suggestion when the set changes.
                key={`${conversation}-${turns.length}`}
                suggestions={
                  turns.length > 0 ? nextSuggestions(turns) : PLACEHOLDERS
                }
              />
            ) : null}
            <Textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              maxLength={CHAT_MAX_QUESTION_CHARS}
              aria-label="Your question"
              rows={hasLog ? 1 : 3}
              className={cn(
                "block max-h-[30dvh] resize-none border-0 bg-transparent px-2 text-base shadow-none transition-[min-height] duration-500 ease-out focus-visible:ring-0 motion-reduce:transition-none md:text-base dark:bg-transparent",
                hasLog ? "min-h-10" : "min-h-22",
              )}
            />
          </div>
          <div className="flex justify-end">
            <Button
              type="submit"
              size="icon"
              aria-label="Ask"
              className="rounded-full transition-transform hover:scale-105 active:scale-95"
              disabled={asking !== null || loadingChat || draft.trim() === ""}
            >
              <ArrowUpIcon aria-hidden="true" />
            </Button>
          </div>
        </form>
      </div>

      {hasLog ? null : (
        <div className="flex flex-wrap justify-center gap-2">
          {examples.map((example, index) => (
            <Button
              key={example}
              type="button"
              variant="outline"
              size="sm"
              className="intro-rise shrink-0 rounded-full"
              style={{ animationDelay: `${270 + index * 60}ms` }}
              onClick={() => void ask(example)}
            >
              {example}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Each suggestion rises into place, rests, and leaves through the top. */
function CyclingPlaceholder({ suggestions }: { suggestions: string[] }) {
  const [index, setIndex] = useState(0);

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-2 top-2 h-6 overflow-hidden text-base text-muted-foreground"
    >
      <span
        key={index}
        className="chat-placeholder block truncate"
        onAnimationEnd={() => setIndex((index + 1) % suggestions.length)}
      >
        {suggestions[index]}
      </span>
    </span>
  );
}

function Actions({ actions }: { actions: string[] }) {
  return (
    <ul aria-label="Changes made" className="space-y-1">
      {actions.map((action, index) => (
        <li
          key={index}
          className="chat-rise flex items-start gap-2 text-sm text-muted-foreground"
          style={{ animationDelay: `${index * 80}ms` }}
        >
          <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {action}
        </li>
      ))}
    </ul>
  );
}

function Thinking() {
  return (
    // Laid out like an answer's first line, so the answer takes its place.
    <div className="chat-rise flex text-muted-foreground">
      {/* One gradient runs from the T through the last dot. */}
      <p className="leading-relaxed">
        <span className="chat-shimmer">
          <LoadingWord />
        </span>
      </p>
    </div>
  );
}

/**
 * Reveals an answer word by word, paced by the frame clock; each word fades in.
 * Shows it whole when motion is reduced.
 */
function useWordReveal(text: string, active: boolean, onStep?: () => void) {
  const [words] = useState(() => text.match(/\s*\S+\s*/g) ?? [text]);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!active) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    // At least 25 words a second, and no answer takes more than 3 seconds.
    const perMs = Math.max(25 / 1000, words.length / 3000);
    let start: number | null = null;
    let frame = window.requestAnimationFrame(function tick(now) {
      start ??= now;
      const next = reduced.matches
        ? words.length
        : Math.min(words.length, Math.ceil((now - start) * perMs));
      setShown(next);
      if (next < words.length) frame = window.requestAnimationFrame(tick);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [words, active]);

  useEffect(() => {
    onStep?.();
  }, [shown, onStep]);

  return words.slice(0, shown);
}

/** Plain text only: stored data may reach an answer, so nothing is rendered. */
function Message({
  role,
  content,
  reveal = false,
  onReveal,
}: ChatTurn & { reveal?: boolean; onReveal?: () => void }) {
  const own = role === "user";
  const words = useWordReveal(content, reveal, reveal ? onReveal : undefined);

  return (
    <div className={cn("chat-rise flex", own && "justify-end")}>
      <p
        className={cn(
          "max-w-[85%] leading-relaxed break-words whitespace-pre-wrap",
          own && "rounded-2xl bg-secondary px-4 py-2",
        )}
      >
        {/* Screen readers get the whole answer at once, not the typing. */}
        <span className="sr-only">
          {own ? "You: " : "Answer: "}
          {content}
        </span>
        <span aria-hidden="true">
          {reveal
            ? words.map((word, index) => (
                <span key={index} className="chat-word">
                  {word}
                </span>
              ))
            : content}
        </span>
      </p>
    </div>
  );
}
