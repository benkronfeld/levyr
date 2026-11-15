"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon, XIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { tagCreateSchema } from "@/lib/companies/schema";
import { tagNameKey } from "@/lib/companies/tags";
import type { CompanyRow, Tag } from "@/lib/companies/types";

const GENERIC_ERROR = "Something went wrong. Try again.";
const MAX_SUGGESTIONS = 8;

interface CompanyTagsCellProps {
  company: CompanyRow;
  allTags: Tag[];
}

/**
 * Inline tag editor for the Custom tags cell. Clicking the cell opens a
 * search/create field; applying or removing a tag saves immediately.
 */
export function CompanyTagsCell({ company, allTags }: CompanyTagsCellProps) {
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState<Tag[]>(company.tags);
  const [known, setKnown] = useState<Tag[]>(allTags);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const appliedIds = useMemo(
    () => new Set(applied.map((tag) => tag.id)),
    [applied],
  );

  const needle = tagNameKey(query);

  const suggestions = useMemo(() => {
    return known
      .filter(
        (tag) =>
          !appliedIds.has(tag.id) &&
          (needle === "" || tagNameKey(tag.name).includes(needle)),
      )
      .sort((a, b) => tagNameKey(a.name).localeCompare(tagNameKey(b.name)))
      .slice(0, MAX_SUGGESTIONS);
  }, [known, appliedIds, needle]);

  const canCreate =
    needle !== "" &&
    !known.some((tag) => tagNameKey(tag.name) === needle);

  function resetTransient() {
    setQuery("");
    setError(null);
  }

  async function attach(tag: Tag): Promise<void> {
    const response = await fetch(`/api/companies/${company.id}/tags`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ tag_id: tag.id }),
    });

    if (!response.ok) {
      setError(await friendlyApiErrorResponse(response));
      return;
    }

    setApplied((current) =>
      current.some((existing) => existing.id === tag.id)
        ? current
        : [...current, tag],
    );
    setQuery("");
    router.refresh();
  }

  async function handleApply(tag: Tag) {
    setPending(true);
    setError(null);
    try {
      await attach(tag);
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  async function handleCreate() {
    const parsed = tagCreateSchema.safeParse({ name: query });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid tag name.");
      return;
    }

    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/tags", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(parsed.data),
      });

      if (!response.ok) {
        setError(await friendlyApiErrorResponse(response));
        return;
      }

      const payload = (await response.json()) as { tag?: Tag };
      const tag = payload.tag;
      if (tag === undefined) {
        setError(GENERIC_ERROR);
        return;
      }

      setKnown((current) =>
        current.some((existing) => existing.id === tag.id)
          ? current
          : [...current, tag],
      );
      await attach(tag);
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  async function handleRemove(tag: Tag) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/companies/${company.id}/tags?tag_id=${encodeURIComponent(tag.id)}`,
        { method: "DELETE", headers: { Accept: "application/json" } },
      );

      // A 404 means the tag is already detached; keep going.
      if (!response.ok && response.status !== 404) {
        setError(await friendlyApiErrorResponse(response));
        return;
      }

      setApplied((current) => current.filter((item) => item.id !== tag.id));
      router.refresh();
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  function handleEnter() {
    if (pending) return;
    if (canCreate) {
      void handleCreate();
      return;
    }
    if (suggestions.length > 0) void handleApply(suggestions[0]);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) resetTransient();
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Edit tags for ${company.name}`}
          className="flex min-h-7 w-full max-w-[16rem] flex-wrap items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none"
        >
          {applied.length === 0 ? (
            <span className="text-gray-500">—</span>
          ) : (
            applied.map((tag) => (
              <Badge
                key={tag.id}
                variant="secondary"
                className="font-normal"
              >
                {tag.name}
              </Badge>
            ))
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="w-80 max-w-[calc(100vw-2rem)] p-3"
      >
        <div className="space-y-2">
          {applied.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {applied.map((tag) => (
                <Badge
                  key={tag.id}
                  variant="secondary"
                  className="gap-0.5 pr-1 font-normal"
                >
                  {tag.name}
                  <button
                    type="button"
                    aria-label={`Remove tag ${tag.name}`}
                    disabled={pending}
                    onClick={() => {
                      void handleRemove(tag);
                    }}
                    className="rounded-full p-0.5 text-gray-500 hover:bg-gray-200 hover:text-black disabled:opacity-50"
                  >
                    <XIcon aria-hidden="true" className="size-3" />
                  </button>
                </Badge>
              ))}
            </div>
          ) : null}

          <Input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                handleEnter();
              }
            }}
            placeholder="Search or create a tag"
            aria-label="Search or create a tag"
            autoComplete="off"
            spellCheck={false}
            autoFocus
          />

          {suggestions.length > 0 || canCreate ? (
            <ul className="max-h-48 space-y-0.5 overflow-y-auto">
              {suggestions.map((tag) => (
                <li key={tag.id}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      void handleApply(tag);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm text-black hover:bg-gray-100 disabled:opacity-50"
                  >
                    <span className="truncate">{tag.name}</span>
                    <PlusIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-gray-400"
                    />
                  </button>
                </li>
              ))}
              {canCreate ? (
                <li>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      void handleCreate();
                    }}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-black hover:bg-gray-100 disabled:opacity-50"
                  >
                    <PlusIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-gray-400"
                    />
                    <span className="truncate">
                      Create &ldquo;{query.trim()}&rdquo;
                    </span>
                  </button>
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="px-1 text-sm text-gray-500">No tags match.</p>
          )}

          {pending ? (
            <p className="text-xs text-gray-500">Saving…</p>
          ) : null}
          {error !== null ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
