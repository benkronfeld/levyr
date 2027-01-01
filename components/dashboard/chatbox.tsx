"use client";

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
import { CheckIcon } from "lucide-react";

import { SendRocket } from "@/components/common/send-rocket";
import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { ChatList } from "@/components/dashboard/chat-list";
import { rememberIntro } from "@/components/dashboard/intro";
import { useConnections } from "@/components/common/use-connections";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import {
  AI_CONNECTION_FAILED,
  autoReply,
  isAiDown,
} from "@/lib/chat/auto-reply";
import type { ChatSummary, StoredTurn } from "@/lib/chat/history";
import {
  CHAT_MAX_ANSWER_CHARS,
  CHAT_MAX_QUESTION_CHARS,
  CHAT_MAX_TURNS,
  type ChatProposal,
  type ChatResponse,
  type ChatTurn,
} from "@/lib/chat/schema";
import {
  choiceState,
  CLIENT_NAMES,
  handOffNote,
  handOffUrl,
  readClaudeModel,
  type ModelChoice,
} from "@/lib/chat/models";
import type { McpProvider } from "@/lib/mcp/types";
import { nextSuggestions } from "@/lib/chat/suggestions";
import { cn } from "@/lib/utils";

const FAILED = "The question could not be answered. Try again.";

type Turn = ChatTurn & Partial<Omit<ChatResponse, "answer">>;

/** What the model is told about an earlier turn, changes included. */
function toRequestTurn({ role, content, actions, proposal }: Turn): ChatTurn {
  let done = actions?.length ? `\n[Done: ${actions.join("; ")}]` : "";
  if (proposal && proposal.status !== "done") {
    const state =
      proposal.status === "pending"
        ? "Waiting for the owner to press Approve"
        : "Cancelled by the owner";
    done = `\n[${state}: ${proposal.steps.join("; ")}]`;
  }
  return { role, content: (content + done).slice(0, CHAT_MAX_ANSWER_CHARS) };
}

const EXAMPLES = [
  "Find NYC founders in my network",
  "Suggest mentors from my contacts",
  "Draft a follow-up to a contact",
];

/** Shown one at a time until a conversation starts: request, question, repeat. */
const PLACEHOLDERS = [
  "Ask about your contacts",
  "Which replies do I still need to answer?",
  "Find founders in New York City in my network",
  "Who should I follow up with?",
  "Show my signal stats",
  "Which companies are in my network?",
];

/**
 * Questions about Levyr's data. With `history`, each answered exchange is saved
 * and listed in the sidebar (the demo saves them in the visitor's tab).
 * A connected Claude opens with the request; otherwise the chat replies by
 * itself. Claude is connected in Settings, not here. With `sample` (the demo)
 * the answers come in the chat.
 */
export function Chatbox({
  greeting,
  history = false,
  examples = EXAMPLES,
  sample = false,
}: {
  /** The page's heading, above the box until a conversation starts. */
  greeting: string;
  history?: boolean;
  examples?: readonly string[];
  sample?: boolean;
}) {
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [chatId, setChatId] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [loadingChat, setLoadingChat] = useState(false);
  // Changes when the conversation is swapped, so messages do not carry over.
  const [conversation, setConversation] = useState(0);
  // The one answer that types itself out: the one just received.
  const [revealIndex, setRevealIndex] = useState<number | null>(null);
  // Only answered questions, so roles always alternate user, assistant.
  const [turns, setTurns] = useState<Turn[]>([]);
  const router = useRouter();
  const [draft, setDraft] = useState("");
  // Presses of the send button, each one a launch of its rocket.
  const [flight, setFlight] = useState(0);
  const model: ModelChoice = sample ? "demo" : "claude";
  const { data } = useConnections(!sample);
  const modelState = choiceState(model, data, sample);
  const [handedOff, setHandedOff] = useState<{
    note: string;
    url: string;
  } | null>(null);
  // A request went to Claude or ChatGPT. It leaves no turns here.
  const [sent, setSent] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [deciding, setDeciding] = useState(false);
  // The proposal whose button press did not go through.
  const [undecided, setUndecided] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    question: string;
    message: string;
  } | null>(null);
  // A message the chosen model could not take. It is not one of the turns, so
  // it is never sent or saved.
  const [refused, setRefused] = useState<string | null>(null);
  // Follows the connection, so it goes away once the model connects.
  const refusal = refused === null ? null : autoReply(model, modelState);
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

  useEffect(scrollToEnd, [turns, asking, failure, refused, scrollToEnd]);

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
    setRefused(null);
    setHandedOff(null);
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
    try {
      const response = await fetch(`/api/chats/${chat.id}`, {
        method: "DELETE",
      });
      if (!response.ok) return false;
    } catch {
      return false;
    }
    setChats((current) =>
      (current ?? []).filter((item) => item.id !== chat.id),
    );
    if (chat.id === chatId) showConversation(null, []);
    return true;
  }

  async function renameChat(chat: ChatSummary, title: string) {
    try {
      const response = await fetch(`/api/chats/${chat.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!response.ok) return false;
    } catch {
      return false;
    }
    setChats((current) =>
      (current ?? []).map((item) =>
        item.id === chat.id ? { ...item, title } : item,
      ),
    );
    return true;
  }

  // Grows and shrinks the textbox with its text, smoothly; its max height is set
  // in CSS. A box that is empty and never grew is left to CSS.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    if (draft !== "" || textarea.style.height !== "") {
      const from = textarea.offsetHeight;
      // Measured at its natural height, then set back so the change animates.
      textarea.style.transition = "none";
      textarea.style.height = "";
      const to = draft === "" ? textarea.offsetHeight : textarea.scrollHeight;
      textarea.style.height = `${from}px`;
      void textarea.offsetHeight;
      textarea.style.transition = "";
      textarea.style.height = `${to}px`;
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
    setRefused(null);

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
        const payload: unknown = await response.json().catch(() => null);
        setFailure({
          question,
          message: isAiDown(payload)
            ? AI_CONNECTION_FAILED
            : friendlyApiErrorPayload(payload, FAILED),
        });
        return;
      }
      const { answer, actions, proposal, suggestions, chat } =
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
          proposal,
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

  /** Approves or cancels the changes an answer prepared. */
  async function decide(proposal: ChatProposal, approve: boolean) {
    if (busyRef.current || chatId === null) return;
    busyRef.current = true;
    setDeciding(true);
    setFailure(null);
    setUndecided(null);
    try {
      const response = await fetch(
        `/api/chats/${chatId}/proposals/${proposal.id}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ approve }),
        },
      );
      if (!response.ok) throw new Error("decision failed");
      const decided = (await response.json()) as Pick<
        Turn,
        "actions" | "proposal"
      >;
      setTurns((previous) =>
        previous.map((turn) =>
          turn.proposal?.id === proposal.id ? { ...turn, ...decided } : turn,
        ),
      );
      if (approve) router.refresh();
    } catch {
      setUndecided(proposal.id);
    } finally {
      busyRef.current = false;
      setDeciding(false);
    }
  }

  /**
   * Opens the chosen client with the request. Runs straight from the click or
   * key press, with nothing awaited first, so the new tab is not blocked.
   */
  function handOff(
    provider: McpProvider,
    request: string,
    fromDraft: boolean,
  ) {
    const { url, prefilled } = handOffUrl(provider, request, readClaudeModel());
    // Copy first: the new tab takes the focus that writing needs.
    let copying: Promise<void>;
    try {
      copying = navigator.clipboard.writeText(request);
    } catch (error) {
      copying = Promise.reject(error);
    }
    window.open(url, "_blank", "noopener,noreferrer");

    const finish = (copied: boolean) => {
      setHandedOff({
        note: handOffNote(provider, { prefilled, copied }),
        url,
      });
      // The box empties only when the request is somewhere else too.
      if (fromDraft && (prefilled || copied)) {
        setDraft((current) => (current.trim() === request ? "" : current));
      } else if (!fromDraft && !prefilled && !copied) {
        setDraft((current) => current || request);
      }
    };
    void copying.then(
      () => finish(true),
      () => finish(false),
    );
  }

  /** Sends a request to the chosen model. */
  function send(request: string, fromDraft: boolean) {
    if (busyRef.current) return;
    if (model === "demo") {
      if (fromDraft) setDraft("");
      void ask(request);
      return;
    }
    if (modelState === "connected") {
      setRefused(null);
      handOff(model, request, fromDraft);
      return;
    }
    // Kept in the box to send again, never over a draft.
    if (!fromDraft) setDraft((current) => current || request);
    // While checking there is nothing to say yet.
    if (modelState === "checking") return;
    followRef.current = true;
    setFailure(null);
    setRefused(request);
  }

  function submit() {
    const question = draft.trim();
    if (question === "") return;
    setFlight((current) => current + 1);
    send(question, true);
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

  const pendingQuestion =
    asking ?? failure?.question ?? (refusal === null ? null : refused);
  const hasLog = turns.length > 0 || pendingQuestion !== null;
  const chatName = chats?.find((chat) => chat.id === chatId)?.title;

  return (
    <section
      aria-labelledby="chat-heading"
      data-started={hasLog || undefined}
      className={cn(
        "flex min-h-0 w-full flex-1 flex-col gap-4",
        // Everything but a started chat's name keeps to the middle column.
        "[&>:not(h1)]:mx-auto [&>:not(h1)]:w-full [&>:not(h1)]:max-w-3xl",
        // Centered until a conversation starts.
        !hasLog && "relative -top-[23px] justify-center md:top-6",
      )}
    >
      {/* The greeting, then the chat's name at the top left once it starts. */}
      <h1
        id="chat-heading"
        className={cn(
          "font-medium tracking-tight",
          !hasLog && "intro-rise text-center text-2xl sm:text-3xl",
          // Held open while the first answer names the chat.
          hasLog &&
            history && [
              "min-h-7 shrink-0 truncate border-b border-border pb-2 text-lg",
              // A bar as tall as the side column's top row, reaching both edges
              // of the page, so the two lines are one.
              "md:-mx-8 md:h-16 md:px-8 md:pb-0 md:leading-[63px]",
              // Up into the page's top padding, unless a banner is above.
              "md:[main>:first-child>section>&]:-mt-10",
              // With the side column shut, the line runs to the left nav and
              // the name stays clear of the button that reopens it.
              "md:[[data-collapsed=true]~main_&]:-ml-14 md:[[data-collapsed=true]~main_&]:pl-14",
              "md:transition-[margin,padding] md:duration-200 md:ease-out motion-reduce:transition-none",
            ],
          hasLog && !history && "sr-only",
        )}
      >
        {hasLog ? (chatName ?? <span className="sr-only">Chat</span>) : greeting}
      </h1>

      {history ? (
        <SidebarSlot>
          <ChatList
            chats={chats}
            activeId={chatId}
            disabled={asking !== null || loadingChat}
            error={historyError}
            onNew={() => {
              // A new chat starts blank, even from one that is already new.
              setDraft("");
              showConversation(null, []);
            }}
            onSelect={(id) => void openChat(id)}
            onRename={renameChat}
            onDelete={removeChat}
          />
        </SidebarSlot>
      ) : null}

      {/* Meets the line under the name, so what scrolls up ends there. */}
      <div className={cn(hasLog && "min-h-40 flex-1", hasLog && history && "-mt-4")}>
        <div
          ref={logRef}
          onScroll={trackScroll}
          role="log"
          aria-live="polite"
          className={cn(
            // Positioned, so the messages' hidden screen-reader text scrolls
            // inside the log instead of stretching the page below the box.
            hasLog && "relative h-full space-y-8 overflow-y-auto pt-6 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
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
              {turn.proposal && turn.proposal.status !== "done" ? (
                <Proposal
                  proposal={turn.proposal}
                  disabled={deciding || asking !== null}
                  onDecide={(approve) => void decide(turn.proposal!, approve)}
                  failed={undecided === turn.proposal.id}
                />
              ) : null}
              {turn.actions?.length ? <Actions actions={turn.actions} /> : null}
            </div>
          ))}
          {pendingQuestion !== null ? (
            <Message role="user" content={pendingQuestion} />
          ) : null}
          {asking !== null ? <Thinking /> : null}
          {refusal !== null && pendingQuestion === refused ? (
            <Message role="assistant" content={refusal} />
          ) : null}
        </div>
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
            "relative z-10 rounded-3xl border border-border/60 border-b-border/25 bg-card transition-[padding,box-shadow,border-color] duration-300 focus-within:border-[#6d4aff]/55 focus-within:[transition-duration:300ms,600ms,600ms] focus-within:shadow-[0_0_20px_rgba(109,74,255,0.2)]",
            // Once started it is one row, as tall as the send button and
            // the same space above and below it.
            hasLog ? "flex items-end gap-2 p-3" : "p-3",
          )}
        >
          <div className="relative min-w-0 flex-1">
            {draft === "" ? (
              <CyclingPlaceholder
                // On the line of the one-row box's text.
                className={hasLog ? "-top-0.5" : "top-0"}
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
              onChange={(event) => {
                setDraft(event.target.value);
                setHandedOff(null);
              }}
              onKeyDown={handleKeyDown}
              maxLength={CHAT_MAX_QUESTION_CHARS}
              aria-label="Your question"
              rows={hasLog ? 1 : 3}
              className={cn(
                "block max-h-[30dvh] resize-none border-0 bg-transparent px-2 text-base shadow-none transition-[height,min-height] duration-200 ease-out [scrollbar-width:none] focus-visible:ring-0 motion-reduce:transition-none md:text-base dark:bg-transparent",
                hasLog ? "min-h-9 py-1.5" : "min-h-[7.8125rem]",
              )}
            />
          </div>
          <div
            className="flex items-end justify-between gap-2"
          >
            <Button
              type="submit"
              size="icon"
              aria-label={
                modelState === "connected" && model !== "demo"
                  ? `Open in ${CLIENT_NAMES[model]}`
                  : "Ask"
              }
              className={cn(
                "ml-auto rounded-full transition-transform hover:scale-105 active:scale-95",
              )}
              disabled={
                asking !== null ||
                loadingChat ||
                modelState === "checking" ||
                draft.trim() === ""
              }
            >
              <SendRocket flight={flight} />
            </Button>
          </div>
        </form>
        <div aria-live="polite" className="px-3 text-sm text-muted-foreground">
          {modelState === "connected" && handedOff !== null ? (
            <p className="mt-2">
              {handedOff.note}{" "}
              <a
                href={handedOff.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-foreground underline underline-offset-2"
              >
                Open again
              </a>
            </p>
          ) : null}
        </div>
      </div>

      {hasLog ? null : (
        <div className="flex justify-center gap-2">
          {examples.map((example, index) => (
            <Button
              key={example}
              type="button"
              variant="outline"
              size="sm"
              className="intro-rise min-w-0 shrink rounded-full"
              style={{ animationDelay: `${270 + index * 60}ms` }}
              onClick={() => send(example, false)}
            >
              <span className="truncate">{example}</span>
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Each suggestion rises into place, rests, and leaves through the top. */
function CyclingPlaceholder({
  suggestions,
  className,
}: {
  suggestions: string[];
  className: string;
}) {
  const [index, setIndex] = useState(0);

  return (
    <span
      aria-hidden="true"
      // Taller than the line, with soft edges, so the text fades in and out
      // instead of being cut off. It rests clear of both fades.
      className={cn(
        "pointer-events-none absolute inset-x-2 h-10 overflow-hidden py-2 text-base text-muted-foreground [mask-image:linear-gradient(to_bottom,transparent,black_30%,black_70%,transparent)]",
        className,
      )}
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

/** What an answer is ready to do, with the button that allows it. */
function Proposal({
  proposal,
  disabled,
  onDecide,
  failed,
}: {
  failed: boolean;
  proposal: ChatProposal;
  disabled: boolean;
  onDecide: (approve: boolean) => void;
}) {
  if (proposal.status === "cancelled") {
    return (
      <p className="text-sm text-muted-foreground">
        Cancelled. Nothing was changed.
      </p>
    );
  }
  return (
    <div
      role="group"
      aria-label="Waiting for your approval"
      className="chat-rise max-w-[85%] space-y-3 rounded-2xl border border-border bg-card p-4"
    >
      <ul className="space-y-1 text-sm">
        {proposal.steps.map((step, index) => (
          <li key={index} className="break-words">
            {step}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={disabled}
          onClick={() => onDecide(true)}
        >
          Approve
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onDecide(false)}
        >
          Cancel
        </Button>
      </div>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          That could not be done. Ask for it again.
        </p>
      ) : null}
    </div>
  );
}

function Thinking() {
  return (
    // Laid out like an answer's first line, so the answer takes its place.
    <div className="chat-rise flex text-muted-foreground">
      {/* One gradient runs from the T through the last dot. */}
      <p className="leading-relaxed">
        <span className="chat-shimmer">
          Thinking…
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
