"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CircleDashedIcon,
  MoreHorizontalIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { sanitizeInput } from "@/lib/leads/format-input";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { tagNameKey } from "@/lib/companies/tags";
import type { FolderColorName } from "@/lib/lists/folder-color";
import { TAG_COLORS, tagBadgeClass, tagColor } from "@/lib/tags/color";
import { tagColorUpdateSchema, tagCreateSchema } from "@/lib/tags/schema";
import type { Tag } from "@/lib/tags/types";
import { cn } from "@/lib/utils";

const GENERIC_ERROR = "Something went wrong. Try again.";
const MAX_SUGGESTIONS = 8;

interface TagsCellProps {
  /** Company API base (`/api/companies/:id`); tags live under `/tags`. */
  entityEndpoint: string;
  /** Company name, for screen readers. */
  entityLabel: string;
  tags: Tag[];
  allTags: Tag[];
}

/**
 * Inline tag editor for a table cell. Badges carry the tag's palette color
 * (automatic by id hash until one is chosen); clicking the cell opens a
 * search/create field, and each applied tag has a "…" menu that stores a
 * color. Applying, removing, or recoloring saves immediately.
 */
export function TagsCell({
  entityEndpoint,
  entityLabel,
  tags,
  allTags,
}: TagsCellProps) {
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState<Tag[]>(tags);
  // Tags created from this cell before the refreshed list arrives.
  const [created, setCreated] = useState<Tag[]>([]);
  // Colors saved from this cell. A refresh also updates `allTags`; remembering
  // the choice keeps the badge correct during the round trip.
  const [colorById, setColorById] = useState<
    Record<string, FolderColorName | null>
  >({});

  // The tag awaiting confirmation before it is deleted everywhere.
  const [doomed, setDoomed] = useState<Tag | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Deleted here, before the refreshed list arrives.
  const [deletedIds, setDeletedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The cell stays mounted across refreshes, so drop what it holds locally
  // once the server sends this row different tags.
  const serverTags = JSON.stringify(
    tags.map((tag) => [tag.id, tag.name, tag.color]),
  );
  const [seenTags, setSeenTags] = useState(serverTags);
  if (seenTags !== serverTags) {
    setSeenTags(serverTags);
    setApplied(tags);
    setColorById({});
  }

  const tagsById = useMemo(
    () => new Map(allTags.map((tag) => [tag.id, tag])),
    [allTags],
  );

  /** The freshest known tag for an applied row (name and color). */
  function displayed(tag: Tag): Tag {
    const base = tagsById.get(tag.id) ?? tag;
    return {
      ...base,
      color: tag.id in colorById ? colorById[tag.id] : base.color,
    };
  }

  const known = useMemo(() => {
    const byId = new Map<string, Tag>();
    for (const tag of [...allTags, ...created]) {
      byId.set(tag.id, {
        ...tag,
        color: tag.id in colorById ? colorById[tag.id] : tag.color,
      });
    }
    return [...byId.values()].filter((tag) => !deletedIds.has(tag.id));
  }, [allTags, created, colorById, deletedIds]);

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
    needle !== "" && !known.some((tag) => tagNameKey(tag.name) === needle);

  function resetTransient() {
    setQuery("");
    setError(null);
  }

  async function attach(tag: Tag): Promise<void> {
    const response = await fetch(`${entityEndpoint}/tags`, {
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

      setCreated((current) =>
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
        `${entityEndpoint}/tags?tag_id=${encodeURIComponent(tag.id)}`,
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

  function askDelete(tag: Tag) {
    setDeleteError(null);
    setDoomed(tag);
  }

  async function handleDelete() {
    if (doomed === null) return;
    const { id } = doomed;
    setPending(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/tags/${id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      // A 404 means it is already gone; keep going.
      if (!response.ok && response.status !== 404) {
        setDeleteError(await friendlyApiErrorResponse(response));
        return;
      }

      setApplied((current) => current.filter((item) => item.id !== id));
      setDeletedIds((current) => new Set(current).add(id));
      setDoomed(null);
      router.refresh();
    } catch {
      setDeleteError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  /** Persists one tag's palette color; "auto" clears it back to the id hash. */
  async function handleColor(tag: Tag, value: string) {
    const parsed = tagColorUpdateSchema.safeParse({
      color: value === "auto" ? null : value,
    });
    if (!parsed.success) return;

    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/tags/${tag.id}`, {
        method: "PATCH",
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
      const saved = payload.tag ?? { ...tag, color: parsed.data.color };

      setColorById((current) => ({ ...current, [saved.id]: saved.color }));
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
    <>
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
          aria-label={`Edit tags for ${entityLabel}`}
          className="flex min-h-7 w-max min-w-full flex-nowrap items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none"
        >
          {applied.length === 0 ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            applied.map((tag) => {
              const shown = displayed(tag);
              return (
                <Badge
                  key={tag.id}
                  variant="outline"
                  className={cn(
                    "font-normal",
                    tagBadgeClass(shown.id, shown.color),
                  )}
                >
                  {shown.name}
                </Badge>
              );
            })
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="w-80 max-w-[calc(100vw-2rem)] p-3"
      >
        <div className="space-y-2">
          {applied.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1">
              {applied.map((tag) => {
                const shown = displayed(tag);
                return (
                <span key={tag.id} className="inline-flex items-center">
                  <Badge
                    variant="outline"
                    className={cn(
                      "gap-0.5 rounded-r-sm pr-1 font-normal",
                      tagBadgeClass(shown.id, shown.color),
                    )}
                  >
                    {shown.name}
                    <button
                      type="button"
                      aria-label={`Remove tag ${shown.name}`}
                      disabled={pending}
                      onClick={() => {
                        void handleRemove(tag);
                      }}
                      className="rounded-full p-0.5 opacity-60 outline-none hover:bg-card/10 hover:opacity-100 focus-visible:opacity-100 disabled:opacity-50"
                    >
                      <XIcon aria-hidden="true" className="size-3" />
                    </button>
                  </Badge>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Options for tag ${shown.name}`}
                        disabled={pending}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <MoreHorizontalIcon aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuRadioGroup
                        value={shown.color ?? "auto"}
                        onValueChange={(value) => {
                          void handleColor(tag, value);
                        }}
                      >
                        <DropdownMenuRadioItem value="auto" disabled={pending}>
                          <CircleDashedIcon
                            aria-hidden="true"
                            className="text-muted-foreground/80"
                          />
                          <span>Automatic</span>
                        </DropdownMenuRadioItem>
                        {TAG_COLORS.map((entry) => (
                          <DropdownMenuRadioItem
                            key={entry.name}
                            value={entry.name}
                            disabled={pending}
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                "size-2.5 rounded-full",
                                entry.dot,
                              )}
                            />
                            <span className="capitalize">{entry.name}</span>
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={pending}
                        onSelect={() => askDelete(shown)}
                      >
                        <Trash2Icon aria-hidden="true" />
                        Delete tag
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </span>
                );
              })}
            </div>
          ) : null}

          <Input
            value={query}
            onChange={(event) => {
              setQuery(sanitizeInput("tags", event.target.value));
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
                <li key={tag.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      void handleApply(tag);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:text-foreground disabled:opacity-50"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2.5 shrink-0 rounded-full",
                          tagColor(tag.id, tag.color).dot,
                        )}
                      />
                      <span className="truncate">{tag.name}</span>
                    </span>
                    <PlusIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-muted-foreground/80"
                    />
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Delete tag ${tag.name}`}
                    disabled={pending}
                    onClick={() => askDelete(tag)}
                    className="text-muted-foreground hover:text-red-300 focus-visible:text-red-300"
                  >
                    <Trash2Icon aria-hidden="true" />
                  </Button>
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
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:text-foreground disabled:opacity-50"
                  >
                    <PlusIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-muted-foreground/80"
                    />
                    <span className="truncate">
                      Create &ldquo;{query.trim()}&rdquo;
                    </span>
                  </button>
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="px-1 text-sm text-muted-foreground">No tags match.</p>
          )}

          {pending ? (
            <p className="text-xs text-muted-foreground">Saving…</p>
          ) : null}
          {error !== null ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>

    <ConfirmDialog
      open={doomed !== null}
      onOpenChange={(next) => {
        if (!next && !pending) setDoomed(null);
      }}
      title={`Delete tag “${doomed?.name ?? ""}”?`}
      description={
        deleteError ??
        "This removes it from every company. It cannot be undone."
      }
      confirmLabel="Delete"
      onConfirm={() => {
        void handleDelete();
      }}
      pending={pending}
      destructive
    />
    </>
  );
}
