"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2Icon, SearchIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface SearchInputProps {
  value: string;
  onCommit: (next: string) => void;
  placeholder?: string;
  label?: string;
  pending?: boolean;
  /** Keep the label as the input's accessible name without rendering it visibly. */
  hideLabel?: boolean;
  /** Extra classes for the input, e.g. a smaller placeholder. */
  inputClassName?: string;
}

const DEBOUNCE_MS = 300;

export function SearchInput({
  value,
  onCommit,
  placeholder = "Search",
  label = "Search",
  pending = false,
  hideLabel = false,
  inputClassName,
}: SearchInputProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedRef = useRef(value);
  const onCommitRef = useRef(onCommit);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  // An externally driven value (for example a URL reset) replaces the draft.
  // Ignore echoes of our own commits so in-flight typing is never clobbered.
  useEffect(() => {
    if (value === lastCommittedRef.current) return;
    lastCommittedRef.current = value;
    setDraft(value);
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  function commit(next: string) {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (next === lastCommittedRef.current) return;
    lastCommittedRef.current = next;
    onCommitRef.current(next);
  }

  function schedule(next: string) {
    setDraft(next);
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      commit(next);
    }, DEBOUNCE_MS);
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
            if (event.key === "Enter") {
              event.preventDefault();
              commit(draft);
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
              className="text-muted-foreground hover:text-foreground"
            >
              <XIcon aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
