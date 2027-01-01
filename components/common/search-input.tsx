"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Loader2Icon, SearchIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  commitSearchDraft,
  createSearchEchoState,
  observeSearchProps,
} from "@/lib/lists/search-draft";
import { cn } from "@/lib/utils";

interface SearchInputProps {
  value: string;
  onCommit: (next: string) => void;
  /** Every keystroke, ahead of the debounced commit. */
  onDraft?: (draft: string) => void;
  placeholder?: string;
  label?: string;
  pending?: boolean;
  /** Keep the label as the input's accessible name without rendering it visibly. */
  hideLabel?: boolean;
  /** Extra classes for the input, e.g. a smaller placeholder. */
  inputClassName?: string;
}

const DEBOUNCE_MS = 80;

export function SearchInput({
  value,
  onCommit,
  onDraft,
  placeholder = "Search",
  label = "Search",
  pending = false,
  hideLabel = false,
  inputClassName,
}: SearchInputProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trackerRef = useRef(createSearchEchoState(value));
  const onCommitRef = useRef(onCommit);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  const cancelTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // An externally driven value (for example a URL reset) replaces the draft.
  // Echoes of our own commits, however late, never clobber what is being typed.
  useEffect(() => {
    const observed = observeSearchProps(trackerRef.current, value, pending);
    trackerRef.current = observed.state;
    if (!observed.replace) return;
    cancelTimer();
    setDraft(value);
  }, [value, pending, cancelTimer]);

  useEffect(() => cancelTimer, [cancelTimer]);

  useEffect(() => {
    onDraft?.(draft);
  }, [draft, onDraft]);

  function commit(next: string) {
    cancelTimer();
    const committed = commitSearchDraft(trackerRef.current, next);
    trackerRef.current = committed.state;
    if (committed.term !== null) onCommitRef.current(committed.term);
  }

  function schedule(next: string) {
    setDraft(next);
    cancelTimer();
    timerRef.current = setTimeout(() => commit(next), DEBOUNCE_MS);
  }

  function handleClear() {
    setDraft("");
    commit("");
    inputRef.current?.focus();
  }

  return (
    <div className="w-full" aria-busy={pending}>
      <Label
        htmlFor={inputId}
        className={hideLabel ? "sr-only" : "mb-1.5 text-xs text-muted-foreground"}
      >
        {label}
      </Label>
      <div className="relative">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          id={inputId}
          type="text"
          inputMode="search"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          placeholder={placeholder}
          onChange={(event) => schedule(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              commit(draft);
            } else if (event.key === "Escape" && draft.length > 0) {
              event.preventDefault();
              handleClear();
            }
          }}
          className={cn(
            "pl-8",
            // The clear button and spinner only exist while typing or pending;
            // an empty search only needs the icon, so the placeholder gets the room.
            draft.length === 0 && !pending ? "pr-3" : "pr-16",
            inputClassName,
          )}
        />
        <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center gap-0.5">
          {pending ? (
            <span className="flex size-6 items-center justify-center">
              <Loader2Icon
                aria-hidden="true"
                className="size-4 animate-spin text-muted-foreground"
              />
              <span className="sr-only">Searching</span>
            </span>
          ) : null}
          {draft.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Clear search"
              onClick={handleClear}
              className="text-muted-foreground hover:text-foreground focus-visible:border-transparent focus-visible:text-foreground focus-visible:ring-0"
            >
              <XIcon aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
