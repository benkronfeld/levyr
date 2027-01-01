"use client";

import { useEffect, useRef, useState } from "react";
import { slideOut } from "@/lib/slide-out";
import { rememberList } from "@/lib/lists/last-list";
import type { PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FolderIcon,
  FolderPlusIcon,
  ListIcon,
  MoreHorizontalIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";

import { InlineRename } from "@/components/lists/inline-rename";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import {
  createDragPreview,
  REORDER_ANIMATION_ID,
  REORDER_DURATION_MS,
  type DragPreview,
} from "@/lib/drag-preview";
import {
  AUTOMATIC_COLOR_COUNT,
  FOLDER_COLORS,
  folderColor,
} from "@/lib/lists/folder-color";
import { folderUpdateSchema, listUpdateSchema } from "@/lib/lists/schema";
import type { FolderColor, FolderColorName } from "@/lib/lists/folder-color";
import { idAfter, moveIdBefore } from "@/lib/lists/reorder";
import {
  containerListIds,
  UNFILED_CONTAINER as UNFILED_KEY,
  withFolderOrder,
  withListMove,
  withListOrder,
  withoutItems,
  withoutUnsaved,
} from "@/lib/lists/tree-edit";
import type {
  AudienceList,
  Folder,
  ListTree,
  ListType,
} from "@/lib/lists/types";
import { usePrefetchPages } from "@/lib/use-prefetch-pages";
import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";
import { cn } from "@/lib/utils";

interface ListPanelProps {
  type: ListType;
  basePath: string;
  tree: ListTree;
  selectedListId: string | null;
}

type DeleteTarget =
  | { kind: "folder"; folder: Folder }
  | { kind: "list"; list: AudienceList };

async function apiRequest<T>(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<T | null> {
  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(await friendlyApiErrorResponse(response));
  }

  if (response.status === 204) return null;
  return (await response.json()) as T;
}

function messageFrom(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : "Something went wrong. Try again.";
}

/** A folder or list being added, shown in the sidebar before it is saved. */
interface NewRow {
  key: number;
  kind: "folder" | "list";
  color: FolderColorName;
  /** Null while the name is being typed. */
  name: string | null;
  /** Set once saved; the row stays until the tree holds it. */
  id: string | null;
  /** The rows of this kind that existed when saving began. */
  known?: ReadonlySet<string>;
}

const NEW_NAME = { folder: "New folder", list: "New list" } as const;

/**
 * The rename in progress. Double-clicking a list also opens it, and opening it
 * rebuilds this panel, so the box has to outlive the component.
 */
let openRename: { id: string; draft: string | null } | null = null;

function setOpenRename(id: string | null) {
  openRename = id === null ? null : { id, draft: null };
}

/** Keeps what has been typed, in case the panel is rebuilt mid-rename. */
function keepDraft(draft: string) {
  if (openRename !== null) openRename.draft = draft;
}

const LINK_FOCUS =
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

type DragKind = "folder" | "list";

interface DragSession {
  kind: DragKind;
  id: string;
  /** The source container: null for folders, a folder id or UNFILED_KEY for lists. */
  container: string | null;
  /** The list container currently under the pointer (lists only). */
  targetContainer: string | null;
  ids: string[];
  /** The tree the preview is built from, fixed for the whole drag. */
  baseTree: ListTree;
  startOverride: { base: ListTree; tree: ListTree } | null;
  source: HTMLElement;
  pointerId: number;
  startX: number;
  startY: number;
  started: boolean;
  preview: DragPreview | null;
  listeners: {
    move: (event: PointerEvent) => void;
    up: (event: PointerEvent) => void;
    cancel: (event: PointerEvent) => void;
    key: (event: KeyboardEvent) => void;
  } | null;
}

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

export function ListPanel({
  type,
  basePath,
  tree,
  selectedListId,
}: ListPanelProps) {
  const router = useRouter();
  // Only one folder is open at a time: the one holding the list currently
  // shown. An unfiled selection (or no selection) leaves every folder closed.
  const selectedFolderId =
    selectedListId === null
      ? null
      : (tree.folders.find((group) =>
          group.lists.some((list) => list.id === selectedListId),
        )?.folder.id ?? null);
  const [openFolderId, setOpenFolderId] = useState<string | null>(
    selectedFolderId,
  );
  useEffect(() => {
    if (selectedListId !== null) rememberList(basePath, selectedListId);
  }, [basePath, selectedListId]);
  const previousSelectedListId = useRef(selectedListId);
  useEffect(() => {
    if (previousSelectedListId.current === selectedListId) return;
    previousSelectedListId.current = selectedListId;
    setOpenFolderId(selectedFolderId);
  }, [selectedListId, selectedFolderId]);

  function listHref(listId: string | null): string {
    const params = new URLSearchParams();
    if (listId !== null) params.set("list_id", listId);
    const query = params.toString();
    return query === "" ? basePath : `${basePath}?${query}`;
  }
  // Every list, so switching between them shows the next one at once.
  usePrefetchPages(
    [...tree.folders.flatMap((group) => group.lists), ...tree.unfiled].map(
      (list) => listHref(list.id),
    ),
  );
  const [newRow, setNewRow] = useState<NewRow | null>(null);
  const newRowKey = useRef(0);
  /** The row being renamed in place, and the name shown while it saves. */
  const [renamingId, setRenamingIdState] = useState<string | null>(
    () => openRename?.id ?? null,
  );
  function setRenamingId(id: string | null) {
    setOpenRename(id);
    setRenamingIdState(id);
  }
  const [savedName, setSavedName] = useState<{
    base: ListTree;
    id: string;
    name: string;
  } | null>(null);
  // The row whose color and delete buttons are out, and whether its delete
  // has had its first click.
  const [actionsId, setActionsId] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  // Colors clicked through here, shown at once and saved in click order.
  const [pickedColors, setPickedColors] = useState<
    ReadonlyMap<string, FolderColorName>
  >(() => new Map());
  const colorSave = useRef<Promise<unknown>>(Promise.resolve());
  const [error, setError] = useState<string | null>(null);

  // Optimistic order for a drop, tied to the props tree it was built from: a
  // server refresh (new tree) or a failed write drops the override, so the
  // panel always falls back to the fetched order.
  const [orderOverride, setOrderOverride] = useState<{
    base: ListTree;
    tree: ListTree;
  } | null>(null);
  // Deleted rows leave at once, without waiting for the refreshed tree.
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const keptTree = withoutItems(
    orderOverride !== null && orderOverride.base === tree
      ? orderOverride.tree
      : tree,
    removedIds,
  );
  // Until the save answers, only the placeholder row shows what is being added.
  const treeView =
    newRow?.known !== undefined && newRow.id === null
      ? withoutUnsaved(keptTree, newRow.kind, newRow.known)
      : keptTree;

  const dragSessionRef = useRef<DragSession | null>(null);
  const currentOrderRef = useRef<string[]>([]);
  const navRef = useRef<HTMLElement>(null);
  const flipPositionsRef = useRef<Map<string, number> | null>(null);
  const flipScopeRef = useRef<
    { kind: "folder" } | { kind: "list"; container: string | null } | null
  >(null);
  const dragStartOverrideRef = useRef<{
    base: ListTree;
    tree: ListTree;
  } | null>(null);
  const [dragging, setDragging] = useState<{
    kind: DragKind;
    id: string;
  } | null>(null);
  const reorderSeq = useRef(0);

  /**
   * FLIP: animate the affected rows from their pre-reorder positions to their
   * new layout so a live reorder slides vertically instead of jumping. Folder
   * reorders animate the whole group (header + lists); list reorders animate
   * the rows in that container.
   */
  useIsomorphicLayoutEffect(() => {
    const before = flipPositionsRef.current;
    const scope = flipScopeRef.current;
    flipPositionsRef.current = null;
    flipScopeRef.current = null;
    if (before === null || scope === null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const nav = navRef.current;
    if (nav === null) return;

    const selector =
      scope.kind === "folder" ? "[data-drag-group]" : '[data-drag-kind="list"]';
    for (const element of nav.querySelectorAll<HTMLElement>(selector)) {
      if (
        scope.kind === "list" &&
        scope.container !== null &&
        element.dataset.dragContainer !== scope.container
      ) {
        continue;
      }
      const id =
        scope.kind === "folder"
          ? element.dataset.dragGroup
          : element.dataset.dragId;
      if (id === undefined) continue;
      const oldTop = before.get(id);
      if (oldTop === undefined) continue;

      // Replace our previous slide so the layout rect is transform-free.
      for (const animation of element.getAnimations()) {
        if (animation.id === REORDER_ANIMATION_ID) animation.cancel();
      }
      const delta = oldTop - element.getBoundingClientRect().top;
      if (Math.abs(delta) < 0.5) continue;

      const animation = element.animate(
        [
          { transform: `translateY(${delta}px)` },
          { transform: "translateY(0)" },
        ],
        { duration: REORDER_DURATION_MS, easing: "ease-out" },
      );
      animation.id = REORDER_ANIMATION_ID;
    }
  }, [orderOverride]);

  const hasAnyList =
    tree.unfiled.length > 0 ||
    tree.folders.some((group) => group.lists.length > 0);

  // A click or Escape anywhere else puts the buttons away.
  useEffect(() => {
    if (actionsId === null) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      const target = event.target;
      if (
        event.type === "pointerdown" &&
        target instanceof Element &&
        target.closest(`[data-row-actions="${actionsId}"]`) !== null
      ) {
        return;
      }
      setActionsId(null);
      setArmed(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [actionsId]);

  const folderIds = treeView.folders.map((group) => group.folder.id);
  const unfiledIds = treeView.unfiled.map((list) => list.id);

  function toggleFolder(folderId: string) {
    setOpenFolderId((current) => (current === folderId ? null : folderId));
  }

  /** Records the visual tops the next order change should animate from. */
  function captureFlipPositions(
    scope: { kind: "folder" } | { kind: "list"; container: string | null },
  ) {
    const nav = navRef.current;
    if (nav === null) return;
    const positions = new Map<string, number>();

    if (scope.kind === "folder") {
      for (const element of nav.querySelectorAll<HTMLElement>(
        "[data-drag-group]",
      )) {
        const id = element.dataset.dragGroup;
        if (id !== undefined) {
          positions.set(id, element.getBoundingClientRect().top);
        }
      }
    } else {
      for (const element of nav.querySelectorAll<HTMLElement>(
        '[data-drag-kind="list"]',
      )) {
        if (
          scope.container !== null &&
          element.dataset.dragContainer !== scope.container
        ) {
          continue;
        }
        const id = element.dataset.dragId;
        if (id !== undefined) {
          positions.set(id, element.getBoundingClientRect().top);
        }
      }
    }

    flipScopeRef.current = scope;
    flipPositionsRef.current = positions;
  }

  /**
   * Pointer-based reorder. The source row is pressed, and after a small
   * movement threshold an opaque clone follows the pointer while the sidebar
   * reorders under it. A click that never crosses the threshold is untouched.
   */
  function handlePointerDown(
    event: ReactPointerEvent<HTMLElement>,
    kind: DragKind,
    container: string | null,
    id: string,
    ids: readonly string[],
  ) {
    if (
      event.button !== 0 ||
      event.pointerType === "touch" ||
      event.target instanceof HTMLInputElement ||
      dragSessionRef.current !== null
    ) {
      return;
    }

    const session: DragSession = {
      kind,
      id,
      container,
      targetContainer: kind === "list" ? (container ?? UNFILED_KEY) : null,
      ids: [...ids],
      baseTree: treeView,
      startOverride: orderOverride,
      source: event.currentTarget,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      started: false,
      preview: null,
      listeners: null,
    };
    dragSessionRef.current = session;
    dragStartOverrideRef.current = orderOverride;

    let finished = false;

    function cleanup() {
      if (session.listeners !== null) {
        window.removeEventListener("pointermove", session.listeners.move);
        window.removeEventListener("pointerup", session.listeners.up);
        window.removeEventListener("pointercancel", session.listeners.cancel);
        window.removeEventListener("keydown", session.listeners.key);
        session.listeners = null;
      }
      try {
        if (session.source.hasPointerCapture(session.pointerId)) {
          session.source.releasePointerCapture(session.pointerId);
        }
      } catch {
        // The pointer may already be released.
      }
      session.preview?.remove();
      session.preview = null;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      if (dragSessionRef.current === session) dragSessionRef.current = null;
      setDragging(null);
    }

    function finish(commit: boolean) {
      if (finished) return;
      finished = true;
      const started = session.started;
      cleanup();
      if (!started) return;

      // A completed drag is not a click; swallow the one that follows.
      const blockClick = (clickEvent: MouseEvent) => {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
      };
      window.addEventListener("click", blockClick, {
        capture: true,
        once: true,
      });
      window.setTimeout(() => {
        window.removeEventListener("click", blockClick, true);
      }, 250);

      const sourceContainer = session.container ?? UNFILED_KEY;
      const targetContainer =
        session.kind === "list"
          ? (session.targetContainer ?? sourceContainer)
          : sourceContainer;
      const changed =
        targetContainer !== sourceContainer ||
        !sameOrder(currentOrderRef.current, session.ids);

      if (!commit || !changed) {
        if (changed) {
          captureFlipPositions(
            session.kind === "folder"
              ? { kind: "folder" }
              : { kind: "list", container: null },
          );
        }
        setOrderOverride(session.startOverride);
        return;
      }

      if (session.kind === "list" && targetContainer !== sourceContainer) {
        void persistMove(
          session.id,
          sourceContainer,
          targetContainer,
          [...currentOrderRef.current],
        );
      } else {
        void persistOrder(
          kind,
          session.kind === "list" ? targetContainer : container,
          [...currentOrderRef.current],
        );
      }
    }

    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== session.pointerId) return;

      if (!session.started) {
        const dx = moveEvent.clientX - session.startX;
        const dy = moveEvent.clientY - session.startY;
        if (Math.hypot(dx, dy) < 5) return;

        session.started = true;
        currentOrderRef.current = [...session.ids];
        session.preview = createDragPreview(
          session.source,
          session.startX,
          session.startY,
        );
        document.body.style.userSelect = "none";
        document.body.style.cursor = "grabbing";
        setDragging({ kind, id: session.id });
        try {
          session.source.setPointerCapture(session.pointerId);
        } catch {
          // Window listeners still track the drag without capture.
        }
      }

      if (moveEvent.cancelable) moveEvent.preventDefault();
      session.preview?.move(moveEvent.clientX, moveEvent.clientY);

      const over = document.elementFromPoint(
        moveEvent.clientX,
        moveEvent.clientY,
      );
      if (!(over instanceof Element)) return;

      if (kind === "folder") {
        const target = over.closest<HTMLElement>('[data-drag-kind="folder"]');
        if (target === null) return;
        const targetId = target.dataset.dragId;
        if (targetId === undefined || targetId === session.id) return;

        const rect = target.getBoundingClientRect();
        const after = moveEvent.clientY >= rect.top + rect.height / 2;
        const idsNow = currentOrderRef.current;
        const beforeId = after ? idAfter(idsNow, targetId) : targetId;
        const next = moveIdBefore(idsNow, session.id, beforeId);
        if (sameOrder(next, idsNow)) return;

        captureFlipPositions({ kind: "folder" });
        currentOrderRef.current = next;
        setOrderOverride({
          base: tree,
          tree: withFolderOrder(session.baseTree, next),
        });
        return;
      }

      // A list can be dropped into any folder, or into Unfiled.
      const sourceContainer = container ?? UNFILED_KEY;
      const listRow = over.closest<HTMLElement>('[data-drag-kind="list"]');
      let nextContainer: string;
      let next: string[];

      if (listRow !== null) {
        const targetId = listRow.dataset.dragId;
        if (targetId === undefined || targetId === session.id) return;
        nextContainer = listRow.dataset.dragContainer ?? UNFILED_KEY;

        const pool = containerListIds(session.baseTree, nextContainer);
        const ids = pool.includes(session.id)
          ? pool
          : [...pool, session.id];
        const rect = listRow.getBoundingClientRect();
        const after = moveEvent.clientY >= rect.top + rect.height / 2;
        const beforeId = after ? idAfter(ids, targetId) : targetId;
        next = moveIdBefore(ids, session.id, beforeId);
      } else {
        const drop = over.closest<HTMLElement>("[data-drop-list-container]");
        const dropKey = drop?.dataset.dropListContainer;
        if (drop === null || dropKey === undefined) return;
        nextContainer = dropKey;

        const pool = containerListIds(session.baseTree, nextContainer);
        // Between rows the pointer lands on the container, not a row; keep the
        // current insertion rather than jumping to the end. Only a header (or
        // an empty container) means "append here".
        const hasRows = pool.some((id) => id !== session.id);
        if (hasRows && over.closest("[data-drop-list-append]") === null) {
          return;
        }
        const ids = pool.includes(session.id)
          ? pool
          : [...pool, session.id];
        next = moveIdBefore(ids, session.id, null);
      }

      if (
        nextContainer === session.targetContainer &&
        sameOrder(next, currentOrderRef.current)
      ) {
        return;
      }

      captureFlipPositions({ kind: "list", container: null });
      session.targetContainer = nextContainer;
      currentOrderRef.current = next;
      setOrderOverride({
        base: tree,
        tree: withListMove(
          session.baseTree,
          session.id,
          sourceContainer,
          nextContainer,
          next,
        ),
      });
    };

    const up = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== session.pointerId) return;
      finish(true);
    };

    const cancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== session.pointerId) return;
      finish(false);
    };

    const key = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape") finish(false);
    };

    session.listeners = { move, up, cancel, key };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
  }

  /**
   * Applies the new order optimistically, then writes positions 0..n-1 through
   * the reorder endpoint. A failure restores the order the drag started with
   * and shows the error.
   */
  async function persistOrder(
    kind: DragKind,
    container: string | null,
    ids: string[],
  ) {
    if (kind === "list" && container === null) return;

    const sequence = reorderSeq.current + 1;
    reorderSeq.current = sequence;
    setError(null);
    setOrderOverride({
      base: tree,
      tree:
        kind === "folder"
          ? withFolderOrder(treeView, ids)
          : withListOrder(treeView, container ?? UNFILED_KEY, ids),
    });

    try {
      const result = await apiRequest<{ ok: boolean }>(
        kind === "folder" ? "/api/folders/reorder" : "/api/lists/reorder",
        "POST",
        kind === "folder"
          ? { type, ids }
          : {
              type,
              folder_id: container === UNFILED_KEY ? null : container,
              ids,
            },
      );
      if (!result?.ok) {
        throw new Error("The new order could not be saved. Try again.");
      }
      router.refresh();
    } catch (mutationError) {
      if (sequence !== reorderSeq.current) return;
      captureFlipPositions(
        kind === "folder"
          ? { kind: "folder" }
          : { kind: "list", container: container ?? UNFILED_KEY },
      );
      setOrderOverride(dragStartOverrideRef.current);
      setError(messageFrom(mutationError));
    }
  }

  /**
   * Refiles a list into another container and writes the target order
   * optimistically, then saves both the folder change and the order in one
   * request. A failure restores the tree the drag started with.
   */
  async function persistMove(
    listId: string,
    fromContainer: string,
    toContainer: string,
    ids: string[],
  ) {
    const sequence = reorderSeq.current + 1;
    reorderSeq.current = sequence;
    setError(null);
    setOrderOverride({
      base: tree,
      tree: withListMove(treeView, listId, fromContainer, toContainer, ids),
    });

    try {
      const result = await apiRequest<{ ok: boolean }>(
        "/api/lists/move",
        "POST",
        {
          list_id: listId,
          folder_id: toContainer === UNFILED_KEY ? null : toContainer,
          ids,
        },
      );
      if (!result?.ok) {
        throw new Error("The list could not be moved. Try again.");
      }
      router.refresh();
    } catch (mutationError) {
      if (sequence !== reorderSeq.current) return;
      captureFlipPositions({ kind: "list", container: null });
      setOrderOverride(dragStartOverrideRef.current);
      setError(messageFrom(mutationError));
    }
  }

  /** The name a row shows: the one just typed, until the tree catches up. */
  function shownName(id: string, name: string): string {
    return savedName?.base === tree && savedName.id === id
      ? savedName.name
      : name;
  }

  /** Saves a name typed into a row. A blank or unchanged one changes nothing. */
  async function rename(
    kind: "folder" | "list",
    id: string,
    current: string,
    typed: string,
  ) {
    setRenamingId(null);
    if (typed.trim() === current) return;
    const parsed = (
      kind === "folder" ? folderUpdateSchema : listUpdateSchema
    ).safeParse({ name: typed });
    const name = parsed.success ? parsed.data.name : undefined;
    if (name === undefined) {
      if (typed.trim() !== "") setError("That name is not allowed.");
      return;
    }

    setError(null);
    setSavedName({ base: tree, id, name });
    try {
      await apiRequest(
        kind === "folder" ? `/api/folders/${id}` : `/api/lists/${id}`,
        "PATCH",
        { name },
      );
      router.refresh();
    } catch (mutationError) {
      setSavedName(null);
      setError(messageFrom(mutationError));
    }
  }

  /** The palette name after `current`, going round. */
  function nextColor(current: string): FolderColorName {
    const index = FOLDER_COLORS.findIndex((entry) => entry.name === current);
    return FOLDER_COLORS[(index + 1) % FOLDER_COLORS.length].name;
  }

  function startNewRow(kind: NewRow["kind"]) {
    setError(null);
    setRenamingId(null);
    newRowKey.current += 1;
    setNewRow({
      key: newRowKey.current,
      kind,
      color:
        FOLDER_COLORS[treeView.folders.length % AUTOMATIC_COLOR_COUNT].name,
      name: null,
      id: null,
    });
  }

  /**
   * Saves the new row and puts it last: among the folders, or in Unfiled.
   * Clicking away saves it too, under the default name if none was typed.
   */
  async function saveNewRow(row: NewRow, typed: string) {
    const name = typed.trim() || NEW_NAME[row.kind];
    const update = (next: NewRow | null) =>
      setNewRow((current) => (current?.key === row.key ? next : current));
    const known = new Set(
      row.kind === "folder"
        ? folderIds
        : [
            ...treeView.folders.flatMap((group) =>
              group.lists.map((list) => list.id),
            ),
            ...unfiledIds,
          ],
    );
    update({ ...row, name, known });

    let id: string;
    try {
      const result = await apiRequest<{ folder?: Folder; list?: AudienceList }>(
        row.kind === "folder" ? "/api/folders" : "/api/lists",
        "POST",
        { name, type },
      );
      const created = result?.folder ?? result?.list;
      if (!created) throw new Error("It could not be created. Try again.");
      id = created.id;
    } catch (mutationError) {
      update(null);
      setError(messageFrom(mutationError));
      return;
    }

    try {
      if (row.kind === "folder") {
        await apiRequest(`/api/folders/${id}`, "PATCH", { color: row.color });
        await apiRequest("/api/folders/reorder", "POST", {
          type,
          ids: [...folderIds, id],
        });
      } else {
        await apiRequest("/api/lists/reorder", "POST", {
          type,
          folder_id: null,
          ids: [...unfiledIds, id],
        });
      }
    } catch (mutationError) {
      // It exists; only its color or place was not saved.
      setError(messageFrom(mutationError));
    }
    update({ ...row, name, id });
    router.refresh();
  }

  /** Moves a folder on to the next color in the palette and saves it. */
  function cycleColor(folder: Folder, current: string) {
    const color = nextColor(current);

    setError(null);
    setPickedColors((picked) => new Map(picked).set(folder.id, color));
    const save = colorSave.current.then(() =>
      apiRequest(`/api/folders/${folder.id}`, "PATCH", { color }),
    );
    colorSave.current = save
      .then(() => {
        router.refresh();
      })
      .catch((mutationError: unknown) => {
        setPickedColors((picked) => {
          const next = new Map(picked);
          next.delete(folder.id);
          return next;
        });
        setError(messageFrom(mutationError));
      });
  }

  /** Deletes at once: the second click on the button is the confirmation. */
  async function remove(target: DeleteTarget) {
    if (deletePending) return;
    setDeletePending(true);
    setError(null);
    const id = target.kind === "folder" ? target.folder.id : target.list.id;
    const restore = await slideOut([id]);
    setRemovedIds((removed) => new Set(removed).add(id));
    try {
      if (target.kind === "folder") {
        await apiRequest<null>(`/api/folders/${target.folder.id}`, "DELETE");
      } else {
        await apiRequest<null>(`/api/lists/${target.list.id}`, "DELETE");
      }

      const removedSelectedList =
        target.kind === "list" && target.list.id === selectedListId;
      setActionsId(null);
      if (removedSelectedList) router.replace(listHref(null));
      router.refresh();
    } catch (mutationError) {
      restore();
      setRemovedIds((removed) => {
        const next = new Set(removed);
        next.delete(id);
        return next;
      });
      setError(messageFrom(mutationError));
    } finally {
      setArmed(false);
      setDeletePending(false);
    }
  }

  /**
   * The three dots at the end of a row. Clicking them slides the row's buttons
   * out to their left: color (folders only), then delete.
   */
  function renderActions(
    target: DeleteTarget,
    colorName?: string,
  ) {
    const item = target.kind === "folder" ? target.folder : target.list;
    const label = `${target.kind} ${item.name}`;
    const open = actionsId === item.id;
    const button = "shrink-0 text-muted-foreground hover:text-foreground";

    return (
      <div
        data-row-actions={item.id}
        className="flex shrink-0 items-center"
        // Pressing a button must not start dragging the row.
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div
          inert={!open || undefined}
          className={cn(
            "flex justify-start overflow-hidden transition-[width] duration-200 ease-out motion-reduce:transition-none",
            !open ? "w-0" : target.kind === "folder" ? "w-12" : "w-6",
          )}
        >
          {target.kind === "folder" ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Change color of ${label}`}
              title="Color"
              onClick={() => cycleColor(target.folder, colorName ?? "")}
              className={button}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-3 rounded-full bg-current",
                  folderColor(
                    target.folder.id,
                    colorName as FolderColorName | undefined,
                  ).icon,
                )}
              />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={
              armed && open ? `Confirm delete ${label}` : `Delete ${label}`
            }
            title={armed && open ? "Click again to delete" : "Delete"}
            disabled={deletePending}
            onClick={() => {
              if (armed) void remove(target);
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
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Actions for ${label}`}
          aria-expanded={open}
          onClick={() => {
            setArmed(false);
            setActionsId(open ? null : item.id);
          }}
          className={button}
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </Button>
      </div>
    );
  }

  function renderListRow(
    list: AudienceList,
    container: string,
    siblingIds: readonly string[],
    color?: FolderColor,
  ) {
    const selected = list.id === selectedListId;

    return (
      <li key={list.id} data-slide-id={list.id}>
        <div
          data-drag-kind="list"
          data-drag-id={list.id}
          data-drag-container={container}
          className="flex items-center gap-0.5 rounded-md"
          onPointerDown={(event) =>
            handlePointerDown(event, "list", container, list.id, siblingIds)
          }
          onDragStart={(event) => event.preventDefault()}
        >
          {renamingId === list.id ? (
            <div className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-sm">
              <ListIcon
                aria-hidden="true"
                className={cn("size-4 shrink-0", color?.nestedIcon)}
              />
              <InlineRename
                label={`Rename list ${list.name}`}
                name={list.name}
                draft={openRename?.draft}
                onDraft={keepDraft}
                onSave={(typed) =>
                  void rename("list", list.id, list.name, typed)
                }
                onCancel={() => setRenamingId(null)}
              />
            </div>
          ) : (
            <Link
              href={listHref(list.id)}
              prefetch={true}
              draggable={false}
              aria-current={selected ? "page" : undefined}
              onDoubleClick={() => setRenamingId(list.id)}
              onKeyDown={(event) => {
                if (event.key === "F2") setRenamingId(list.id);
              }}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-sm select-none",
                LINK_FOCUS,
                selected
                  ? "font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <ListIcon
                aria-hidden="true"
                className={cn("size-4 shrink-0", color?.nestedIcon)}
              />
              <span className="truncate">
                {shownName(list.id, list.name)}
              </span>
              <span className="ml-auto shrink-0 pl-1 text-xs tabular-nums text-muted-foreground">
                {list.member_count ?? 0}
              </span>
            </Link>
          )}
          {renderActions({ kind: "list", list })}
        </div>
      </li>
    );
  }

  // Dropped for good once the saved row arrives with the tree; only hiding it
  // would bring it back when that folder or list is deleted.
  const arrived =
    newRow !== null &&
    newRow.id !== null &&
    (folderIds.includes(newRow.id) || unfiledIds.includes(newRow.id));
  if (arrived) setNewRow(null);
  const adding = arrived ? null : newRow;

  /** The new row's name: a box while it is typed, then the name as text. */
  function newRowName(row: NewRow) {
    return row.name === null ? (
      <InlineRename
        key={row.key}
        label={`Name of the new ${row.kind}`}
        name={NEW_NAME[row.kind]}
        onDraft={() => {}}
        onSave={(typed) => void saveNewRow(row, typed)}
        onCancel={() => setNewRow(null)}
      />
    ) : (
      <span className="truncate">{row.name}</span>
    );
  }

  return (
    <nav
      ref={navRef}
      aria-label="Lists"
      data-slide-clip
      className="space-y-3"
    >
      <div className="flex items-center justify-between gap-1 pl-2 md:-mx-2">
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Lists
        </h2>
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="New folder"
            title="New folder"
            onClick={() => startNewRow("folder")}
            className="text-brand hover:text-brand-hover"
          >
            <FolderPlusIcon aria-hidden="true" className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="New list"
            title="New list"
            onClick={() => startNewRow("list")}
            className="text-brand hover:text-brand-hover"
          >
            <PlusIcon aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {!hasAnyList && adding === null ? (
        <div className="py-4 text-center">
          <p className="text-sm font-medium text-foreground">No lists yet</p>
        </div>
      ) : null}

      <div className="space-y-1 md:-mx-2">
        {treeView.folders.map((group) => {
          const collapsed = openFolderId !== group.folder.id;
          const color = folderColor(
            group.folder.id,
            pickedColors.get(group.folder.id) ?? group.folder.color,
          );
          const siblingIds = group.lists.map((entry) => entry.id);
          return (
            <div
              key={group.folder.id}
              data-drag-group={group.folder.id}
              data-slide-id={group.folder.id}
              data-drop-list-container={group.folder.id}
              className="space-y-1"
            >
              <div>
                <div
                  data-drag-kind="folder"
                  data-drag-id={group.folder.id}
                  data-drop-list-append=""
                  className="flex items-center gap-0.5 rounded-md"
                  onPointerDown={(event) =>
                    handlePointerDown(
                      event,
                      "folder",
                      null,
                      group.folder.id,
                      folderIds,
                    )
                  }
                  onDragStart={(event) => event.preventDefault()}
                >
                  {renamingId === group.folder.id ? (
                    <div className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-sm font-medium">
                      <FolderIcon
                        aria-hidden="true"
                        className={cn(
                          "size-4 shrink-0",
                          color.icon,
                          collapsed && "fill-current",
                        )}
                      />
                      <InlineRename
                        label={`Rename folder ${group.folder.name}`}
                        name={group.folder.name}
                        draft={openRename?.draft}
                        onDraft={keepDraft}
                        onSave={(typed) =>
                          void rename(
                            "folder",
                            group.folder.id,
                            group.folder.name,
                            typed,
                          )
                        }
                        onCancel={() => setRenamingId(null)}
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleFolder(group.folder.id)}
                      onDoubleClick={() => setRenamingId(group.folder.id)}
                      onKeyDown={(event) => {
                        if (event.key === "F2") setRenamingId(group.folder.id);
                      }}
                      aria-expanded={!collapsed}
                      className={cn(
                        // The same inset as the title, so the icon starts
                        // under the L of "Lists".
                        "flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm font-medium text-muted-foreground select-none hover:text-foreground",
                        LINK_FOCUS,
                      )}
                    >
                      <FolderIcon
                        aria-hidden="true"
                        className={cn(
                          "size-4 shrink-0",
                          color.icon,
                          collapsed && "fill-current",
                        )}
                      />
                      <span className="truncate">
                        {shownName(group.folder.id, group.folder.name)}
                      </span>
                    </button>
                  )}
                  {renderActions(
                    { kind: "folder", folder: group.folder },
                    color.name,
                  )}
                </div>
              </div>

              <div
                className={cn(
                  "grid transition-[grid-template-rows] duration-150 ease-out motion-reduce:transition-none",
                  collapsed ? "grid-rows-[0fr]" : "grid-rows-[1fr]",
                )}
                inert={collapsed || undefined}
                aria-hidden={collapsed || undefined}
              >
                <ul className="min-h-0 overflow-hidden space-y-0.5 pl-2">
                  {group.lists.length > 0 ? (
                    group.lists.map((list) =>
                      renderListRow(list, group.folder.id, siblingIds, color),
                    )
                  ) : (
                    <li className="px-2 py-1 text-sm text-muted-foreground">
                      No lists
                    </li>
                  )}
                </ul>
              </div>
            </div>
          );
        })}

        {adding?.kind === "folder" ? (
          <div className="flex items-center gap-0.5">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-sm font-medium text-muted-foreground">
              <FolderIcon
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0 fill-current",
                  folderColor(adding.id ?? "", adding.color).icon,
                )}
              />
              {newRowName(adding)}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Change color of the new folder"
              title="Color"
              disabled={adding.name !== null}
              // The name box keeps focus, so this does not save the row.
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() =>
                setNewRow({ ...adding, color: nextColor(adding.color) })
              }
              className="shrink-0"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-3 rounded-full bg-current",
                  folderColor(adding.id ?? "", adding.color).icon,
                )}
              />
            </Button>
          </div>
        ) : null}

        {treeView.unfiled.length > 0 || adding?.kind === "list" ? (
          <div
            data-drop-list-container={UNFILED_KEY}
            className="space-y-1 pt-1"
          >
            <p
              data-drop-list-append=""
              className="px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"
            >
              Unfiled
            </p>
            <ul className="space-y-0.5">
              {treeView.unfiled.map((list) =>
                renderListRow(list, UNFILED_KEY, unfiledIds),
              )}
              {adding?.kind === "list" ? (
                <li className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground">
                  <ListIcon aria-hidden="true" className="size-4 shrink-0" />
                  {newRowName(adding)}
                </li>
              ) : null}
            </ul>
          </div>
        ) : dragging?.kind === "list" ? (
          <div
            data-drop-list-container={UNFILED_KEY}
            className="rounded-md border border-dashed border-border px-2 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"
          >
            Unfiled
          </div>
        ) : null}
      </div>
    </nav>
  );
}
