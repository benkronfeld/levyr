"use client";

import { useState, type FormEvent } from "react";
import { EllipsisIcon, PencilIcon, Trash2Icon } from "lucide-react";

import { LoadingWord } from "@/components/common/loading-word";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CHAT_TITLE_MAX_CHARS, type ChatSummary } from "@/lib/chat/history";

interface ChatMenuProps {
  chat: ChatSummary;
  disabled: boolean;
  /** Both resolve false when the change did not save. */
  onRename: (chat: ChatSummary, title: string) => Promise<boolean>;
  onDelete: (chat: ChatSummary) => Promise<boolean>;
}

type View = "menu" | "rename" | "delete";

const ITEM =
  "flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * A saved chat's three-dot button. Its pop-out opens beside the sidebar and
 * holds rename and delete, including the delete question.
 */
export function ChatMenu({ chat, disabled, onRename, onDelete }: ChatMenuProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("menu");
  const [title, setTitle] = useState(chat.title);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleOpenChange(next: boolean) {
    if (pending) return;
    if (next) {
      setView("menu");
      setTitle(chat.title);
      setError(null);
    }
    setOpen(next);
  }

  async function run(change: Promise<boolean>, failed: string) {
    setPending(true);
    setError(null);
    const saved = await change;
    setPending(false);
    if (saved) setOpen(false);
    else setError(failed);
  }

  function rename(event: FormEvent) {
    event.preventDefault();
    const next = title.trim();
    if (pending || next === "") return;
    if (next === chat.title) {
      setOpen(false);
      return;
    }
    void run(onRename(chat, next), "That chat could not be renamed.");
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Options for chat: ${chat.title}`}
          disabled={disabled}
          className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=open]:text-foreground md:absolute md:right-0 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 md:data-[state=open]:opacity-100"
        >
          <EllipsisIcon aria-hidden="true" className="size-4" />
        </button>
      </PopoverTrigger>

      <PopoverContent
        side="right"
        align="start"
        // Puts the first option level with the chat's name: its centre is 21px
        // below the pop-out's top, the row's centre 14px below the button's.
        alignOffset={-7}
        sideOffset={14}
        // One size for every view: two 32px rows. Leaves the way it came.
        className="w-40 p-1 data-[state=closed]:slide-out-to-left-2"
      >
        {view === "menu" ? (
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => setView("rename")}
              className={`${ITEM} hover:text-foreground`}
            >
              <PencilIcon aria-hidden="true" className="size-3.5" />
              Rename
            </button>
            <button
              type="button"
              onClick={() => setView("delete")}
              className={`${ITEM} text-destructive hover:text-red-300`}
            >
              <Trash2Icon aria-hidden="true" className="size-3.5" />
              Delete
            </button>
          </div>
        ) : null}

        {view === "rename" ? (
          <form onSubmit={rename} className="space-y-0.5">
            <Input
              aria-label="Chat name"
              aria-invalid={error !== null}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onFocus={(event) => event.target.select()}
              maxLength={CHAT_TITLE_MAX_CHARS}
              autoFocus
              autoComplete="off"
              disabled={pending}
              className="h-8 px-2 focus-visible:ring-0"
            />
            <div className="grid grid-cols-2 gap-0.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="brand"
                size="sm"
                disabled={pending || title.trim() === ""}
              >
                {pending ? <LoadingWord /> : error !== null ? "Retry" : "Rename"}
              </Button>
            </div>
          </form>
        ) : null}

        {view === "delete" ? (
          <div className="space-y-0.5">
            <p
              className={`flex h-8 items-center px-2 text-sm font-medium ${
                error !== null ? "text-destructive" : ""
              }`}
            >
              {error !== null ? "Not deleted" : "Delete this chat?"}
            </p>
            <div className="grid grid-cols-2 gap-0.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                autoFocus
                disabled={pending}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={pending}
                onClick={() =>
                  void run(onDelete(chat), "That chat could not be deleted.")
                }
              >
                {pending ? <LoadingWord /> : error !== null ? "Retry" : "Delete"}
              </Button>
            </div>
          </div>
        ) : null}

        {/* Read out, not shown: a line here would grow the box. */}
        {error !== null ? (
          <p role="alert" className="sr-only">
            {error}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
