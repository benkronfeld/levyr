"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import type { AudienceList, Folder } from "@/lib/lists/types";
import { cn } from "@/lib/utils";

const NAME_MAX_LENGTH = 100;
const GENERIC_ERROR = "Could not save. Try again.";

type NameKind = "folder" | "list";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Reads the saved name from `{ folder }` or `{ list }`, else the draft. */
function readSavedName(
  payload: unknown,
  kind: NameKind,
  fallback: string,
): string {
  if (!isRecord(payload) || !isRecord(payload[kind])) return fallback;
  const name = payload[kind].name;
  return typeof name === "string" ? name : fallback;
}

/** Mirrors the server's list/folder name rules for instant feedback. */
function validateName(value: string): string | null {
  const name = value.trim();
  if (name.length === 0) return "Enter a name.";
  if (name.length > NAME_MAX_LENGTH) {
    return "Name must be 100 characters or fewer.";
  }
  return null;
}

interface EditableNameProps {
  kind: NameKind;
  /** Current, server-backed value. */
  value: string;
  /** PATCHes the name and resolves with the canonical saved value. */
  onSave: (name: string) => Promise<string>;
}

/**
 * A heading segment that becomes an input on a single click. Enter or blur
 * saves, Escape cancels. The editor replaces the text in place so the heading
 * keeps its size and position.
 */
function EditableName({ kind, value, onSave }: EditableNameProps) {
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  // The last value known to be current, so a server refresh syncs the segment
  // without clobbering the optimistic value set during a save.
  const knownValueRef = useRef(value);

  const [displayValue, setDisplayValue] = useState(value);
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (value === knownValueRef.current) return;
    knownValueRef.current = value;
    setDisplayValue(value);
  }, [value]);

  // Entering edit mode focuses and selects the current name.
  useEffect(() => {
    if (!editing) return;
    const input = inputRef.current;
    if (input === null) return;
    input.focus();
    input.select();
  }, [editing]);

  function startEditing() {
    if (savingRef.current) return;
    setDraft(displayValue);
    setError(null);
    setEditing(true);
  }

  function cancelEditing() {
    if (savingRef.current) return;
    setDraft(displayValue);
    setError(null);
    setEditing(false);
  }

  async function commit() {
    if (savingRef.current) return;

    const next = draft.trim();

    // Nothing changed: close without a request.
    if (next === displayValue) {
      setError(null);
      setEditing(false);
      return;
    }

    const message = validateName(draft);
    if (message !== null) {
      setError(message);
      return;
    }

    const previous = displayValue;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    // Optimistic: show the new name immediately.
    setDisplayValue(next);

    try {
      const canonical = await onSave(next);
      knownValueRef.current = canonical;
      setDisplayValue(canonical);
      setDraft(canonical);
      setEditing(false);
    } catch (caught) {
      setDisplayValue(previous);
      setError(
        caught instanceof Error && caught.message.trim() !== ""
          ? caught.message
          : GENERIC_ERROR,
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const unit = kind === "folder" ? "folder" : "list";

  return (
    <span className="relative inline-flex min-w-0">
      {editing ? (
        <input
          ref={inputRef}
          type="text"
          value={draft}
          maxLength={NAME_MAX_LENGTH}
          disabled={saving}
          aria-busy={saving}
          aria-label={`${kind === "folder" ? "Folder" : "List"} name`}
          aria-invalid={error !== null}
          aria-describedby={error !== null ? errorId : undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setDraft(event.target.value);
            if (error !== null) setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void commit();
            } else if (event.key === "Escape") {
              event.preventDefault();
              cancelEditing();
            }
          }}
          onBlur={() => {
            void commit();
          }}
          style={{
            width: `${Math.min(Math.max(draft.length + 1, 6), 40)}ch`,
          }}
          className={cn(
            "h-8 min-w-0 rounded-sm border border-border bg-card px-1 text-lg font-medium tracking-tight text-foreground outline-none",
            "focus:border-brand focus:ring-2 focus:ring-brand/20",
            "disabled:opacity-60",
            error !== null && "border-destructive",
          )}
        />
      ) : (
        <button
          type="button"
          onClick={startEditing}
          aria-label={`Rename ${unit} ${displayValue}`}
          className="min-w-0 max-w-full truncate rounded-sm text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
        >
          {displayValue}
        </button>
      )}
      {error !== null ? (
        <span
          id={errorId}
          role="alert"
          className="absolute top-full left-0 z-10 mt-1 text-xs whitespace-nowrap text-destructive"
        >
          {error}
        </span>
      ) : null}
    </span>
  );
}

interface ListBreadcrumbProps {
  /** The page's own noun, shown as the first segment when the list is unfiled. */
  defaultLabel: string;
  list: AudienceList | null;
  /** Folder containing the list, or null when it is unfiled. */
  folder: Folder | null;
}

/**
 * The People/Companies page heading. The folder and list names are editable in
 * place; the fixed audience noun ("People", "Companies") is plain text because
 * it is not a user-named record.
 */
export function ListBreadcrumb({
  defaultLabel,
  list,
  folder,
}: ListBreadcrumbProps) {
  const router = useRouter();

  async function saveName(
    kind: NameKind,
    id: string,
    name: string,
  ): Promise<string> {
    const response = await fetch(
      `/api/${kind === "folder" ? "folders" : "lists"}/${id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ name }),
      },
    );

    if (!response.ok) {
      throw new Error(await friendlyApiErrorResponse(response));
    }

    const saved = readSavedName(await response.json(), kind, name);
    router.refresh();
    return saved;
  }

  if (list === null) {
    return <span className="shrink-0">{defaultLabel}</span>;
  }

  return (
    <>
      {folder === null ? (
        <span className="min-w-0 truncate">{defaultLabel}</span>
      ) : (
        <EditableName
          kind="folder"
          value={folder.name}
          onSave={(name) => saveName("folder", folder.id, name)}
        />
      )}
      <span aria-hidden="true" className="shrink-0 text-muted-foreground/80">
        /
      </span>
      <EditableName
        kind="list"
        value={list.name}
        onSave={(name) => saveName("list", list.id, name)}
      />
    </>
  );
}
