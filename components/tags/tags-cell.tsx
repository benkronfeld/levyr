"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { sanitizeInput } from "@/lib/leads/format-input";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { MAX_TAG_NAME_LENGTH, tagNameKey } from "@/lib/companies/tags";
import { slideOut } from "@/lib/slide-out";
import { nextTagColor, tagBadgeClass, tagColor } from "@/lib/tags/color";
import { tagCreateSchema, tagNameSchema } from "@/lib/tags/schema";
import type { Tag } from "@/lib/tags/types";
import { cn } from "@/lib/utils";

const GENERIC_ERROR = "Something went wrong. Try again.";

interface TagsCellProps {
  /** Company API base (`/api/companies/:id`); tags live under `/tags`. */
  entityEndpoint: string;
  /** Company name, for screen readers. */
  entityLabel: string;
  tags: Tag[];
  allTags: Tag[];
}

/** How far to move the menu so that its left border lies on the column's. */
function offsetToColumnEdge(trigger: HTMLElement): number {
  const cell = trigger.closest("td");
  if (cell === null) return 0;
  return (
    cell.getBoundingClientRect().left - trigger.getBoundingClientRect().left
  );
}

/**
 * Inline tag editor for a table cell. Badges carry the tag's palette color
 * (automatic by id hash until one is chosen); clicking the cell opens a
 * search/create field over the tags not yet applied. There a row's circle
 * cycles its color and its "…" slides out rename and delete. Every change
 * saves immediately.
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
  const [alignOffset, setAlignOffset] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [applied, setApplied] = useState<Tag[]>(tags);
  // Tags created from this cell before the refreshed list arrives.
  const [created, setCreated] = useState<Tag[]>([]);
  // Names and colors saved from this cell, shown during the round trip.
  const [overrides, setOverrides] = useState<
    Record<string, Partial<Pick<Tag, "name" | "color">>>
  >({});

  // The row whose edit and delete buttons are out, and whether its delete has
  // had its first click.
  const [actionsId, setActionsId] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  // The row being renamed in place.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  // Guards the blur that follows Enter or Escape.
  const editingRef = useRef<string | null>(null);
  // Color clicks save in click order.
  const colorSave = useRef<Promise<void>>(Promise.resolve());
  const colorSaves = useRef(0);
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
    setOverrides({});
  }

  const tagsById = useMemo(
    () => new Map(allTags.map((tag) => [tag.id, tag])),
    [allTags],
  );

  /** The freshest known tag for an applied row (name and color). */
  function displayed(tag: Tag): Tag {
    return { ...(tagsById.get(tag.id) ?? tag), ...overrides[tag.id] };
  }

  const known = useMemo(() => {
    const byId = new Map<string, Tag>();
    // The refreshed list wins over what was created here.
    for (const tag of [...created, ...allTags]) {
      byId.set(tag.id, { ...tag, ...overrides[tag.id] });
    }
    return [...byId.values()].filter((tag) => !deletedIds.has(tag.id));
  }, [allTags, created, overrides, deletedIds]);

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
      .sort((a, b) => tagNameKey(a.name).localeCompare(tagNameKey(b.name)));
  }, [known, appliedIds, needle]);

  const canCreate =
    needle !== "" && !known.some((tag) => tagNameKey(tag.name) === needle);

  function resetTransient() {
    setQuery("");
    setError(null);
    setActionsId(null);
    setArmed(false);
    setEditingId(null);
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
      // It joins the list only, so its color can be set before it is applied.
      setQuery("");
      router.refresh();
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

  /** Deletes at once: the second click on the button is the confirmation. */
  async function handleDelete(id: string) {
    if (pending) return;
    setPending(true);
    setError(null);
    const restore = await slideOut([id]);
    setDeletedIds((current) => new Set(current).add(id));

    const undo = (message: string) => {
      restore();
      setDeletedIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      setError(message);
    };

    try {
      const response = await fetch(`/api/tags/${id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      // A 404 means it is already gone; keep going.
      if (!response.ok && response.status !== 404) {
        undo(await friendlyApiErrorResponse(response));
        return;
      }

      setActionsId(null);
      router.refresh();
    } catch {
      undo(GENERIC_ERROR);
    } finally {
      setArmed(false);
      setPending(false);
    }
  }

  function override(id: string, changes: Partial<Pick<Tag, "name" | "color">>) {
    setOverrides((current) => ({
      ...current,
      [id]: { ...current[id], ...changes },
    }));
  }

  /** PATCHes one tag; returns the error to show, or null when saved. */
  async function patchTag(
    id: string,
    changes: Partial<Pick<Tag, "name" | "color">>,
  ): Promise<string | null> {
    try {
      const response = await fetch(`/api/tags/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(changes),
      });
      return response.ok ? null : await friendlyApiErrorResponse(response);
    } catch {
      return GENERIC_ERROR;
    }
  }

  /** Moves a tag on to the next palette color, shown at once. */
  function cycleColor(tag: Tag) {
    const color = nextTagColor(tagColor(tag.id, tag.color).name);
    setError(null);
    override(tag.id, { color });
    colorSaves.current += 1;
    colorSave.current = colorSave.current.then(async () => {
      const failure = await patchTag(tag.id, { color });
      if (failure !== null) {
        override(tag.id, { color: tag.color });
        setError(failure);
      }
      colorSaves.current -= 1;
      // One refresh after the last click, so an older color never flashes back.
      if (colorSaves.current === 0) router.refresh();
    });
  }

  function startRename(tag: Tag) {
    editingRef.current = tag.id;
    setEditingId(tag.id);
    setDraft(tag.name);
    setActionsId(null);
    setArmed(false);
    setError(null);
  }

  function cancelRename() {
    editingRef.current = null;
    setEditingId(null);
  }

  async function saveRename(tag: Tag) {
    if (editingRef.current !== tag.id) return;
    cancelRename();

    const parsed = tagNameSchema.safeParse(draft);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid tag name.");
      return;
    }
    if (parsed.data === tag.name) return;

    override(tag.id, { name: parsed.data });
    const failure = await patchTag(tag.id, { name: parsed.data });
    if (failure !== null) {
      override(tag.id, { name: tag.name });
      setError(failure);
      return;
    }
    router.refresh();
  }

  function handleEnter() {
    if (pending) return;
    if (canCreate) {
      void handleCreate();
      return;
    }
    if (needle !== "" && suggestions.length > 0) {
      void handleApply(suggestions[0]);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Saved values are in the fetched tags by now; drop older ones.
        if (next && colorSaves.current === 0) setOverrides({});
        if (next && triggerRef.current) {
          setAlignOffset(offsetToColumnEdge(triggerRef.current));
        }
        setOpen(next);
        if (!next) resetTransient();
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`Edit tags for ${entityLabel}`}
          className="flex min-h-7 w-max min-w-full flex-nowrap items-center gap-1 rounded py-0.5 text-left focus-visible:bg-accent focus-visible:outline-none"
        >
          {applied.length === 0 ? (
            <span className="-mx-1 rounded-sm px-1 text-muted-foreground hover:bg-accent">
              —
            </span>
          ) : (
            applied.map((tag) => {
              const shown = displayed(tag);
              return (
                <Badge
                  key={tag.id}
                  variant="outline"
                  className={cn(
                    "font-normal hover:bg-accent",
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
        alignOffset={alignOffset}
        className="w-60 max-w-[calc(100vw-2rem)] rounded-none p-3"
        onEscapeKeyDown={(event) => {
          // Escape leaves the rename first, the menu second.
          if (editingRef.current === null) return;
          event.preventDefault();
          cancelRename();
        }}
      >
        {/* 12px from the search box to what is drawn above and below it. */}
        <div>
          {applied.length > 0 ? (
            <div className="mb-3 flex flex-wrap items-center gap-1">
              {applied.map((tag) => {
                const shown = displayed(tag);
                return (
                  <Badge
                    key={tag.id}
                    variant="outline"
                    className={cn(
                      "gap-0.5 pr-1 font-normal",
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
            // A row's text sits 9px inside it; the margins allow for that, so
            // the space around the menu's content matches on every side.
            <ul
              data-slide-clip
              className="mt-[3px] -mr-1.5 -mb-[9px] max-h-48 overflow-y-auto"
            >
              {suggestions.map((tag) => {
                const out = actionsId === tag.id;
                const action =
                  "shrink-0 text-muted-foreground hover:text-foreground";
                return (
                  <li
                    key={tag.id}
                    data-slide-id={tag.id}
                    className="flex h-7 items-center"
                  >
                    <button
                      type="button"
                      aria-label={`Change color of tag ${tag.name}`}
                      title="Color"
                      onClick={() => cycleColor(tag)}
                      className="flex h-7 w-5 shrink-0 items-center rounded focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2.5 rounded-full",
                          tagColor(tag.id, tag.color).dot,
                        )}
                      />
                    </button>
                    {editingId === tag.id ? (
                      <input
                        value={draft}
                        onChange={(event) =>
                          setDraft(sanitizeInput("tags", event.target.value))
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void saveRename(tag);
                          }
                        }}
                        onBlur={() => {
                          void saveRename(tag);
                        }}
                        aria-label={`New name for tag ${tag.name}`}
                        maxLength={MAX_TAG_NAME_LENGTH}
                        autoComplete="off"
                        spellCheck={false}
                        autoFocus
                        className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          void handleApply(tag);
                        }}
                        className="h-7 min-w-0 flex-1 truncate rounded text-left text-sm text-muted-foreground hover:text-foreground disabled:opacity-50"
                      >
                        {tag.name}
                      </button>
                    )}
                    {/* The sidebar's slide-out: the buttons come out leftward. */}
                    <div
                      inert={!out || undefined}
                      className={cn(
                        "flex shrink-0 justify-start overflow-hidden transition-[width] duration-200 ease-out motion-reduce:transition-none",
                        out ? "w-12" : "w-0",
                      )}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Rename tag ${tag.name}`}
                        title="Edit"
                        onClick={() => startRename(tag)}
                        className={action}
                      >
                        <PencilIcon aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={
                          armed && out
                            ? `Confirm delete tag ${tag.name}`
                            : `Delete tag ${tag.name}`
                        }
                        title={armed && out ? "Click again to delete" : "Delete"}
                        disabled={pending}
                        onClick={() => {
                          if (armed) void handleDelete(tag.id);
                          else setArmed(true);
                        }}
                        className={cn(
                          action,
                          armed &&
                            out &&
                            "text-destructive hover:text-destructive",
                        )}
                      >
                        <Trash2Icon
                          aria-hidden="true"
                          className={cn(
                            armed &&
                              out &&
                              "animate-[trash-shake_0.4s_ease-in-out] motion-reduce:animate-none",
                          )}
                        />
                      </Button>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Actions for tag ${tag.name}`}
                      aria-expanded={out}
                      onClick={() => {
                        setArmed(false);
                        setActionsId(out ? null : tag.id);
                      }}
                      className={action}
                    >
                      <MoreHorizontalIcon aria-hidden="true" />
                    </Button>
                  </li>
                );
              })}
              {canCreate ? (
                <li className="flex h-7 items-center">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      void handleCreate();
                    }}
                    className="flex h-7 w-full min-w-0 items-center gap-2 rounded text-left text-sm text-muted-foreground hover:text-foreground disabled:opacity-50"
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
            <p className="mt-3 text-sm text-muted-foreground">No tags match.</p>
          )}

          {pending ? (
            <p className="mt-3 text-xs text-muted-foreground">Saving…</p>
          ) : null}
          {error !== null ? (
            <p role="alert" className="mt-3 text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
