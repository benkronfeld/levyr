"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type KeyboardEvent,
} from "react";
import { XIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { BIO_MAX_CHARS, BIO_MAX_WORDS } from "@/lib/bio/text";
import { companyUpdateSchema } from "@/lib/companies/schema";
import type { CompanyRow } from "@/lib/companies/types";
import { sanitizeInput } from "@/lib/leads/format-input";
import { leadUpdateSchema } from "@/lib/leads/schema";
import type { LeadRow } from "@/lib/leads/types";
import { matchList } from "@/lib/lists/match";
import { cn } from "@/lib/utils";

const FIELDS = {
  person: [
    "email",
    "phone",
    "company",
    "job_title",
    "location",
    "linkedin_url",
    "bio",
  ],
  company: ["website", "location", "industry", "size", "linkedin_url", "bio"],
} as const;

export interface ProfileLists {
  ids: string[];
  names: string[];
}

interface ListOption {
  id: string;
  name: string;
}

interface Draft {
  values: Record<string, string>;
  chosen: ListOption[];
  typed: string;
}

interface ProfileEditOptions {
  kind: "person" | "company";
  record: LeadRow | CompanyRow;
  lists: ProfileLists | null;
  onSaved: (record: LeadRow | CompanyRow, lists: ProfileLists) => void;
}

/** A value as the profile shows it, so editing starts from the same text. */
function shownValue(record: LeadRow | CompanyRow, field: string): string {
  const value = (record as unknown as Record<string, string | null>)[field];
  if (field === "website" || field === "linkedin_url") {
    return (value ?? "").replace(/^https?:\/\//i, "").replace(/\/$/, "");
  }
  return value ?? "";
}

/** The state of a profile being edited in place. */
export function useProfileEdit({
  kind,
  record,
  lists,
  onSaved,
}: ProfileEditOptions) {
  const path = kind === "person" ? "leads" : "companies";
  const [draft, setDraft] = useState<Draft | null>(null);
  const [options, setOptions] = useState<ListOption[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const editing = draft !== null;

  useEffect(() => {
    if (!editing) return;
    const controller = new AbortController();
    void fetch(`/api/lists?type=${path}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return;
        setOptions(((await response.json()) as { lists: ListOption[] }).lists);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [editing, path]);

  const chosen = draft?.chosen ?? [];
  const match = matchList(
    options.filter((list) => !chosen.some((entry) => entry.id === list.id)),
    draft?.typed ?? "",
  );

  function start() {
    if (lists === null) return;
    setErrors({});
    setFormError(null);
    setDraft({
      values: Object.fromEntries(
        FIELDS[kind].map((field) => [field, shownValue(record, field)]),
      ),
      chosen: lists.ids.map((id, index) => ({
        id,
        name: lists.names[index] ?? "",
      })),
      typed: "",
    });
  }

  function setValue(field: string, value: string) {
    // A value is one line, however it was pasted.
    const line = value.replace(/[\r\n]+/g, " ");
    setDraft(
      (current) =>
        current && {
          ...current,
          values: {
            ...current.values,
            [field]: field === "bio" ? line : sanitizeInput(field, line),
          },
        },
    );
  }

  function update(next: Partial<Draft>) {
    setDraft((current) => current && { ...current, ...next });
  }

  function addMatch() {
    if (match !== undefined) update({ chosen: [...chosen, match], typed: "" });
  }

  async function save() {
    if (draft === null || lists === null || saving) return;
    setFormError(null);
    // A list still being typed counts too.
    const wanted = match === undefined ? chosen : [...chosen, match];

    // Only what changed is sent, so an old value never blocks another edit.
    const changed = Object.fromEntries(
      Object.entries(draft.values).filter(
        ([field, value]) => value !== shownValue(record, field),
      ),
    );
    const schema = kind === "person" ? leadUpdateSchema : companyUpdateSchema;
    const parsed = schema.safeParse(changed);
    const next: Record<string, string> = {};
    // The panel shows no more than this many words of a bio.
    const bioWords = changed.bio?.match(/\S+/g)?.length ?? 0;
    if (bioWords > BIO_MAX_WORDS) {
      next.bio = `Must be ${BIO_MAX_WORDS} words or fewer.`;
    }
    if (!parsed.success || next.bio !== undefined) {
      for (const issue of parsed.error?.issues ?? []) {
        next[String(issue.path[0])] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});

    const add = wanted
      .filter((list) => !lists.ids.includes(list.id))
      .map((list) => list.id);
    const remove = lists.ids.filter(
      (id) => !wanted.some((list) => list.id === id),
    );

    setSaving(true);
    try {
      const send = (url: string, method: string, body: unknown) =>
        fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      let saved: unknown = record;

      if (Object.keys(changed).length > 0) {
        const response = await send(
          `/api/${path}/${record.id}`,
          "PATCH",
          changed,
        );
        if (!response.ok) {
          const payload = (await response
            .clone()
            .json()
            .catch(() => null)) as {
            field_errors?: Record<string, string>;
          } | null;
          setErrors(payload?.field_errors ?? {});
          setFormError(await friendlyApiErrorResponse(response));
          return;
        }
        const body = (await response.json()) as Record<string, unknown>;
        saved = body[kind === "person" ? "lead" : "company"] ?? record;
      }

      if (add.length + remove.length > 0) {
        const response = await send(`/api/${path}/bulk`, "POST", {
          action: "set_lists",
          ids: [record.id],
          add_list_ids: add,
          remove_list_ids: remove,
        });
        if (!response.ok) {
          setFormError(await friendlyApiErrorResponse(response));
          return;
        }
      }

      setDraft(null);
      onSaved(saved as LeadRow | CompanyRow, {
        ids: wanted.map((list) => list.id),
        names: wanted.map((list) => list.name),
      });
    } catch {
      setFormError("Something went wrong. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return {
    draft,
    match,
    errors,
    formError,
    saving,
    start,
    setValue,
    update,
    addMatch,
    save,
  };
}

/** Null unless the profile around is being edited. */
export const ProfileEditContext = createContext<ReturnType<
  typeof useProfileEdit
> | null>(null);

export function useEditing() {
  const edit = useContext(ProfileEditContext);
  return edit?.draft ? { ...edit, draft: edit.draft } : null;
}

function FieldError({ field }: { field: string }) {
  const message = useContext(ProfileEditContext)?.errors[field];
  return message ? (
    <span role="alert" className="block text-xs text-destructive">
      {message}
    </span>
  ) : null;
}

export function EditError() {
  const message = useEditing()?.formError;
  return message ? (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null;
}

/**
 * A value edited where it stands: the same type and place as the text it
 * replaces, wrapping as that does, with a hairline underneath.
 */
export function EditableValue({
  field,
  label,
  className,
  placeholder = "—",
}: {
  field: string;
  label: string;
  className?: string;
  placeholder?: string;
}) {
  const edit = useEditing();
  if (edit === null) return null;

  return (
    <>
      <textarea
        aria-label={label}
        rows={1}
        value={edit.draft.values[field] ?? ""}
        placeholder={placeholder}
        maxLength={field === "bio" ? BIO_MAX_CHARS : undefined}
        autoComplete="off"
        spellCheck={field === "bio"}
        onChange={(event) => edit.setValue(field, event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          void edit.save();
        }}
        className={cn(
          "block field-sizing-content w-full resize-none overflow-hidden bg-transparent p-0 break-all shadow-[0_1px_0_var(--border)] outline-none placeholder:text-muted-foreground focus:shadow-[0_1px_0_var(--foreground)]",
          field === "bio" && "leading-normal break-words",
          // A long link scrolls on its one line, so nothing below moves.
          field === "linkedin_url" && "h-5 whitespace-nowrap",
          className,
        )}
      />
      <FieldError field={field} />
    </>
  );
}

/** The list badges, plus a place to type another. */
export function EditableLists() {
  const edit = useEditing();
  if (edit === null) return null;
  const { chosen, typed } = edit.draft;
  const match = edit.match;
  const completes =
    match?.name.toLowerCase().startsWith(typed.toLowerCase()) === true;

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (edit === null) return;
    if (match !== undefined && (event.key === "Enter" || event.key === "Tab")) {
      event.preventDefault();
      edit.addMatch();
    } else if (event.key === "Enter" && typed.trim() === "") {
      void edit.save();
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chosen.map((list) => (
        <Badge
          key={list.id}
          variant="secondary"
          className="max-w-full gap-1 font-normal"
        >
          <span className="truncate">{list.name}</span>
          {/* The last list stays: without one the record is lost. */}
          {chosen.length > 1 ? (
            <button
              type="button"
              aria-label={`Remove from ${list.name}`}
              onClick={() =>
                edit.update({
                  chosen: chosen.filter((entry) => entry.id !== list.id),
                })
              }
              className="pointer-events-auto cursor-pointer text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground"
            >
              <XIcon aria-hidden="true" className="size-3" />
            </button>
          ) : null}
        </Badge>
      ))}
      <span className="relative h-[1.375rem] min-w-32 flex-1 text-xs">
        {/* The guess, in gray behind what is typed. */}
        {match !== undefined ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre"
          >
            <span className="invisible">{typed}</span>
            <span className="text-muted-foreground">
              {completes ? match.name.slice(typed.length) : `  → ${match.name}`}
            </span>
          </span>
        ) : null}
        <input
          aria-label="Add to a list"
          value={typed}
          placeholder="Add a list"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => edit.update({ typed: event.target.value })}
          onKeyDown={onKeyDown}
          className="relative block h-full w-full bg-transparent outline-none placeholder:text-muted-foreground"
        />
      </span>
    </div>
  );
}
