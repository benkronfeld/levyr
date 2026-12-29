"use client";

import { PlusIcon } from "lucide-react";

import { ChatMenu } from "@/components/dashboard/chat-menu";
import { Button } from "@/components/ui/button";
import type { ChatSummary } from "@/lib/chat/history";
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
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full justify-start border-transparent px-0 has-[>svg]:px-0 md:h-10"
        disabled={disabled}
        onClick={onNew}
      >
        <PlusIcon aria-hidden="true" />
        New chat
      </Button>

      {error !== null ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}

      <ul aria-label="Saved chats" className="space-y-1">
        {chats?.map((chat) => {
          const active = chat.id === activeId;
          return (
            <li
              key={chat.id}
              className={cn(
                "group relative flex items-center rounded-md transition-colors",
                active
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <button
                type="button"
                aria-current={active ? "true" : undefined}
                title={chat.title}
                disabled={disabled}
                onClick={() => onSelect(chat.id)}
                className="min-w-0 flex-1 truncate rounded-md py-2 pr-1 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:pr-0 md:group-focus-within:pr-7 md:group-hover:pr-7"
              >
                {chat.title}
              </button>
              <ChatMenu
                chat={chat}
                disabled={disabled}
                onRename={onRename}
                onDelete={onDelete}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
