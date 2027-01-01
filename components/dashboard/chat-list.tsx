"use client";

import { useRef, useState } from "react";
import {
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { CHAT_TITLE_MAX_CHARS, type ChatSummary } from "@/lib/chat/history";
import { slideOut } from "@/lib/slide-out";
import { cn } from "@/lib/utils";

interface ChatListProps {
  /** Null while loading. */
  chats: readonly ChatSummary[] | null;
  activeId: string | null;
  /** A question is being answered, so the conversation cannot be swapped. */
  disabled: boolean;
  error: string | null;
  onNew: () => void;
  onSelect: (id: string) => void;
  onRename: (chat: ChatSummary, title: string) => Promise<boolean>;
  onDelete: (chat: ChatSummary) => Promise<boolean>;
}

/** The saved chats, shown in the Dashboard's sidebar. */
export function ChatList({
  chats,
  activeId,
  disabled,
  error,
  onNew,
  onSelect,
  onRename,
  onDelete,
}: ChatListProps) {
  // Each click remounts the plus and the label, which replays their animation.
  const [starts, setStarts] = useState(0);
  // The row whose rename and delete buttons are out, and whether its delete has
  // had its first click.
  const [actionsId, setActionsId] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  function closeActions() {
    setActionsId(null);
    setArmed(false);
  }

  async function rename(chat: ChatSummary, typed: string) {
    setRenamingId(null);
    const title = typed.trim();
    if (title === "" || title === chat.title) return;
    setFailure(null);
    if (!(await onRename(chat, title))) {
      setFailure("That chat could not be renamed.");
    }
  }

  async function remove(chat: ChatSummary) {
    setPending(true);
    setFailure(null);
    const restore = await slideOut([chat.id]);
    if (await onDelete(chat)) {
      closeActions();
    } else {
      restore();
      setArmed(false);
      setFailure("That chat could not be deleted.");
    }
    setPending(false);
  }

  return (
    // Lined up with the nav rail: New chat beside the first icon, then one chat
    // beside each icon below, at the rail's spacing.
    <div className="space-y-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        // Never lights up: it moves instead.
        className="group/new w-full justify-start border-transparent px-0 hover:bg-card has-[>svg]:px-0 md:h-10"
        disabled={disabled}
        onClick={() => {
          setStarts((count) => count + 1);
          onNew();
        }}
      >
        {/* Hover turns the plus a quarter and eases the label away from it.
            Pulls the plus itself, not its empty box, to the names' left edge. */}
        <span className="-ml-[3px] flex motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover/new:rotate-90">
          <PlusIcon
            key={starts}
            aria-hidden="true"
            className={cn("size-4", starts > 0 && "new-chat-pop")}
          />
        </span>
        {/* A click eases the label away and glides up a fresh one. */}
        <span className="flex motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover/new:translate-x-0.5">
          <span key={starts} className={cn(starts > 0 && "new-chat-roll")}>
            New chat
          </span>
        </span>
      </Button>

      {(failure ?? error) !== null ? (
        <p role="alert" className="text-xs text-destructive">
          {failure ?? error}
        </p>
      ) : null}

      <ul aria-label="Saved chats" data-slide-clip className="space-y-1">
        {chats?.map((chat) => {
          const active = chat.id === activeId;
          const open = actionsId === chat.id;
          const button = "shrink-0 text-muted-foreground hover:text-foreground";
          return (
            <li
              key={chat.id}
              data-slide-id={chat.id}
              className={cn(
                "group relative flex items-center rounded-md transition-colors",
                active
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onKeyDown={(event) => {
                if (event.key === "Escape") closeActions();
              }}
            >
              {renamingId === chat.id ? (
                <RenameBox
                  title={chat.title}
                  onSave={(typed) => void rename(chat, typed)}
                  onCancel={() => setRenamingId(null)}
                />
              ) : (
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  title={chat.title}
                  disabled={disabled}
                  onClick={() => onSelect(chat.id)}
                  className="min-w-0 flex-1 truncate rounded-md py-2.5 pr-1 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {chat.title}
                </button>
              )}
              {/* The buttons slide in from the right, beside the dots. */}
              <div
                inert={!open || undefined}
                className={cn(
                  "flex shrink-0 overflow-hidden transition-[width] duration-200 ease-out motion-reduce:transition-none",
                  open ? "w-12" : "w-0",
                )}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Rename chat: ${chat.title}`}
                  title="Rename"
                  disabled={disabled || pending}
                  onClick={() => {
                    closeActions();
                    setRenamingId(chat.id);
                  }}
                  className={button}
                >
                  <PencilIcon aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`${armed && open ? "Confirm delete" : "Delete"} chat: ${chat.title}`}
                  title={armed && open ? "Click again to delete" : "Delete"}
                  disabled={disabled || pending}
                  onClick={() => {
                    if (armed) void remove(chat);
                    else setArmed(true);
                  }}
                  className={cn(
                    button,
                    armed &&
                      open &&
                      "text-destructive hover:text-destructive",
                  )}
                >
                  <Trash2Icon
                    aria-hidden="true"
                    className={cn(
                      armed &&
                        open &&
                        "animate-[trash-shake_0.4s_ease-in-out] motion-reduce:animate-none",
                    )}
                  />
                </Button>
              </div>
              {/* On a pointer screen the dots take no room until the row is
                  hovered, focused or open. */}
              <div
                className={cn(
                  "flex shrink-0 overflow-hidden",
                  !open &&
                    "md:w-0 md:group-focus-within:w-6 md:group-hover:w-6",
                )}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Options for chat: ${chat.title}`}
                  aria-expanded={open}
                  disabled={disabled}
                  onClick={() => {
                    setArmed(false);
                    setActionsId(open ? null : chat.id);
                  }}
                  className={button}
                >
                  <MoreHorizontalIcon aria-hidden="true" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The chat's name typed over in its row. Enter or leaving saves, Escape not. */
function RenameBox({
  title,
  onSave,
  onCancel,
}: {
  title: string;
  onSave: (typed: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(title);
  // Enter and Escape remove the box, which can blur it on the way out.
  const done = useRef(false);

  function finish(save: boolean) {
    if (done.current) return;
    done.current = true;
    if (save) onSave(draft);
    else onCancel();
  }

  return (
    <input
      aria-label="Chat name"
      value={draft}
      maxLength={CHAT_TITLE_MAX_CHARS}
      autoFocus
      autoComplete="off"
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          finish(true);
        }
        if (event.key === "Escape") finish(false);
      }}
      className="min-w-0 flex-1 bg-transparent py-2.5 pr-1 text-sm text-foreground outline-none"
    />
  );
}
