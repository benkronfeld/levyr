"use client";

import { useEffect, useRef, useState } from "react";
import { changedListFields } from "@/lib/lists/list-changes";
import { rememberList } from "@/lib/lists/last-list";
import type { PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CircleDashedIcon,
  FolderIcon,
  FolderPlusIcon,
  ListIcon,
  MoreHorizontalIcon,
  PaletteIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { FolderDialog } from "@/components/lists/folder-dialog";
import { ListDialog } from "@/components/lists/list-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import {
  createDragPreview,
  REORDER_ANIMATION_ID,
  REORDER_DURATION_MS,
  type DragPreview,
} from "@/lib/drag-preview";
import {
  FOLDER_COLORS,
  folderColor,
  isFolderColorName,
} from "@/lib/lists/folder-color";
import type { FolderColor, FolderColorName } from "@/lib/lists/folder-color";
import { idAfter, moveIdBefore } from "@/lib/lists/reorder";
import {
  containerListIds,
  UNFILED_CONTAINER as UNFILED_KEY,
  withFolderOrder,
  withListMove,
  withListOrder,
} from "@/lib/lists/tree-edit";
import type {
  AudienceList,
  Folder,
  ListTree,
  ListType,
} from "@/lib/lists/types";
import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";
import { cn } from "@/lib/utils";

interface ListPanelProps {
  type: ListType;
  basePath: string;
  tree: ListTree;
  selectedListId: string | null;
  /** Kept on list links so switching lists does not change the page size. */
  pageSize?: number;
}

type FolderDialogState =
  | { mode: "create" }
  | { mode: "rename"; folder: Folder };

type ListDialogState =
  | { mode: "create"; folderId: string | null }
  | { mode: "rename"; list: AudienceList };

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
  pageSize,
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

  /** A list link that keeps the current page size across a list switch. */
  function listHref(listId: string | null): string {
    const params = new URLSearchParams();
    if (listId !== null) params.set("list_id", listId);
    if (pageSize !== undefined) params.set("page_size", String(pageSize));
    const query = params.toString();
    return query === "" ? basePath : `${basePath}?${query}`;
  }
  const [folderDialog, setFolderDialog] = useState<FolderDialogState | null>(
    null,
  );
  const [listDialog, setListDialog] = useState<ListDialogState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [dialogPending, setDialogPending] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [colorPendingFolderId, setColorPendingFolderId] = useState<
    string | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  // Optimistic order for a drop, tied to the props tree it was built from: a
  // server refresh (new tree) or a failed write drops the override, so the
  // panel always falls back to the fetched order.
  const [orderOverride, setOrderOverride] = useState<{
    base: ListTree;
    tree: ListTree;
  } | null>(null);
  const treeView =
    orderOverride !== null && orderOverride.base === tree
      ? orderOverride.tree
      : tree;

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

  // The tree is already scoped by type; filter defensively so the picker can
  // never offer a folder that belongs to the other audience type.
  const folderOptions = tree.folders
    .map((group) => group.folder)
    .filter((folder) => folder.type === type);
  const hasAnyList =
    tree.unfiled.length > 0 ||
    tree.folders.some((group) => group.lists.length > 0);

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

  function openNewFolder() {
    setDialogError(null);
    setFolderDialog({ mode: "create" });
  }

  function openRenameFolder(folder: Folder) {
    setDialogError(null);
    setFolderDialog({ mode: "rename", folder });
  }

  /**
   * Persists a folder color from the actions submenu. "auto" sends null, which
   * clears the stored color and falls back to the deterministic id hash. The
   * tree re-reads the stored value after `router.refresh()`.
   */
  async function updateFolderColor(folder: Folder, value: string) {
    if ((folder.color ?? "auto") === value) return;
    if (colorPendingFolderId === folder.id) return;

    let color: FolderColorName | null;
    if (value === "auto") {
      color = null;
    } else if (isFolderColorName(value)) {
      color = value;
    } else {
      return;
    }

    setColorPendingFolderId(folder.id);
    setError(null);
    try {
      const result = await apiRequest<{ folder: Folder }>(
        `/api/folders/${folder.id}`,
        "PATCH",
        { color },
      );
      if (!result?.folder) {
        throw new Error("The folder color could not be saved. Try again.");
      }
      router.refresh();
    } catch (mutationError) {
      setError(messageFrom(mutationError));
    } finally {
      setColorPendingFolderId(null);
    }
  }

  function openNewList() {
    setDialogError(null);
    setListDialog({ mode: "create", folderId: null });
  }

  function openRenameList(list: AudienceList) {
    setDialogError(null);
    setListDialog({ mode: "rename", list });
  }

  /**
   * Creates a folder from inside the list dialog. The picker selects the
   * returned folder itself; refreshing the tree makes it appear in the sidebar
   * without closing the open dialog.
   */
  async function createFolderFromList(name: string): Promise<Folder> {
    const result = await apiRequest<{ folder: Folder }>("/api/folders", "POST", {
      name,
      type,
    });
    const created = result?.folder;
    if (!created) {
      throw new Error("The folder could not be created. Try again.");
    }
    router.refresh();
    return created;
  }

  async function submitFolder(values: { name: string }) {
    if (!folderDialog) return;
    setDialogPending(true);
    setDialogError(null);
    try {
      const result =
        folderDialog.mode === "create"
          ? await apiRequest<{ folder: Folder }>("/api/folders", "POST", {
              name: values.name,
              type,
            })
          : await apiRequest<{ folder: Folder }>(
              `/api/folders/${folderDialog.folder.id}`,
              "PATCH",
              { name: values.name },
            );

      if (!result?.folder) {
        throw new Error("The folder could not be saved. Try again.");
      }
      setFolderDialog(null);
      router.refresh();
    } catch (mutationError) {
      setDialogError(messageFrom(mutationError));
    } finally {
      setDialogPending(false);
    }
  }

  async function submitList(values: {
    name: string;
    folder_id: string | null;
  }) {
    if (!listDialog) return;
    setDialogPending(true);
    setDialogError(null);
    try {
      if (listDialog.mode === "create") {
        const result = await apiRequest<{ list: AudienceList }>(
          "/api/lists",
          "POST",
          { name: values.name, type, folder_id: values.folder_id },
        );
        const created = result?.list;
        if (!created) {
          throw new Error("The list could not be created. Try again.");
        }
        setListDialog(null);
        router.push(listHref(created.id));
        router.refresh();
      } else {
        const changes = changedListFields(listDialog.list, values);
        if (changes === null) {
          setListDialog(null);
          return;
        }
        const result = await apiRequest<{ list: AudienceList }>(
          `/api/lists/${listDialog.list.id}`,
          "PATCH",
          changes,
        );
        if (!result?.list) {
          throw new Error("The list could not be saved. Try again.");
        }
        setListDialog(null);
        router.refresh();
      }
    } catch (mutationError) {
      setDialogError(messageFrom(mutationError));
    } finally {
      setDialogPending(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeletePending(true);
    setError(null);
    try {
      if (deleteTarget.kind === "folder") {
        await apiRequest<null>(
          `/api/folders/${deleteTarget.folder.id}`,
          "DELETE",
        );
      } else {
        await apiRequest<null>(`/api/lists/${deleteTarget.list.id}`, "DELETE");
      }

      const removedSelectedList =
        deleteTarget.kind === "list" &&
        deleteTarget.list.id === selectedListId;
      setDeleteTarget(null);
      if (removedSelectedList) router.replace(listHref(null));
      router.refresh();
    } catch (mutationError) {
      setError(messageFrom(mutationError));
      setDeleteTarget(null);
    } finally {
      setDeletePending(false);
    }
  }

  function renderListRow(
    list: AudienceList,
    container: string,
    siblingIds: readonly string[],
    color?: FolderColor,
  ) {
    const selected = list.id === selectedListId;

    return (
      <li key={list.id}>
        <div
          data-drag-kind="list"
          data-drag-id={list.id}
          data-drag-container={container}
          className={cn(
            "flex items-center gap-0.5 rounded-md",
            dragging?.id === list.id && "ring-1 ring-border ring-inset",
          )}
          onPointerDown={(event) =>
            handlePointerDown(event, "list", container, list.id, siblingIds)
          }
          onDragStart={(event) => event.preventDefault()}
        >
          <Link
            href={listHref(list.id)}
            draggable={false}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-sm",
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
            <span className="truncate">{list.name}</span>
            <span className="ml-auto shrink-0 pl-1 text-xs tabular-nums text-muted-foreground">
              {list.member_count ?? 0}
            </span>
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Actions for list ${list.name}`}
                className="shrink-0 text-muted-foreground hover:text-foreground"
              >
                <MoreHorizontalIcon aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => openRenameList(list)}>
                <PencilIcon aria-hidden="true" />
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setDeleteTarget({ kind: "list", list })}
              >
                <Trash2Icon aria-hidden="true" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </li>
    );
  }

  const folderDialogName =
    folderDialog && folderDialog.mode === "rename"
      ? folderDialog.folder.name
      : "";

  return (
    <nav
      ref={navRef}
      aria-label="Lists"
      className="space-y-3 md:border-t md:border-border md:pt-4"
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
            onClick={openNewFolder}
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
            onClick={openNewList}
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

      {!hasAnyList ? (
        <div className="py-4 text-center">
          <p className="text-sm font-medium text-foreground">No lists yet</p>
        </div>
      ) : null}

      <div className="space-y-1 md:-mx-2">
        {treeView.folders.map((group) => {
          const collapsed = openFolderId !== group.folder.id;
          const color = folderColor(group.folder.id, group.folder.color);
          const siblingIds = group.lists.map((entry) => entry.id);
          return (
            <div
              key={group.folder.id}
              data-drag-group={group.folder.id}
              data-drop-list-container={group.folder.id}
              className="space-y-1"
            >
              <div>
                <div
                  data-drag-kind="folder"
                  data-drag-id={group.folder.id}
                  data-drop-list-append=""
                  className={cn(
                    "flex items-center gap-0.5 rounded-md",
                    dragging?.id === group.folder.id &&
                      "ring-1 ring-border ring-inset",
                  )}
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
                  <button
                  type="button"
                  onClick={() => toggleFolder(group.folder.id)}
                  aria-expanded={!collapsed}
                  className={cn(
                    // Compact left inset: the section column is narrow, so the
                    // tree sits closer to the edge and names keep more room.
                    "flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 py-1.5 text-left text-sm font-medium text-muted-foreground hover:text-foreground",
                    LINK_FOCUS,
                  )}
                >
                  {collapsed ? (
                    <ChevronRightIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground/80"
                    />
                  ) : (
                    <ChevronDownIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground/80"
                    />
                  )}
                  <FolderIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0",
                      color.icon,
                      collapsed && "fill-current",
                    )}
                  />
                  <span className="truncate">{group.folder.name}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Actions for folder ${group.folder.name}`}
                      className="shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      <MoreHorizontalIcon aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() => openRenameFolder(group.folder)}
                    >
                      <PencilIcon aria-hidden="true" />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <PaletteIcon aria-hidden="true" />
                        Color
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        <DropdownMenuRadioGroup
                          value={group.folder.color ?? "auto"}
                          onValueChange={(value) =>
                            void updateFolderColor(group.folder, value)
                          }
                        >
                          <DropdownMenuRadioItem
                            value="auto"
                            disabled={colorPendingFolderId === group.folder.id}
                          >
                            <CircleDashedIcon
                              aria-hidden="true"
                              className="text-muted-foreground/80"
                            />
                            <span>Automatic</span>
                          </DropdownMenuRadioItem>
                          {FOLDER_COLORS.map((entry) => (
                            <DropdownMenuRadioItem
                              key={entry.name}
                              value={entry.name}
                              disabled={
                                colorPendingFolderId === group.folder.id
                              }
                            >
                              <span
                                aria-hidden="true"
                                className={cn("size-2 rounded-full", entry.dot)}
                              />
                              <span className="capitalize">{entry.name}</span>
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() =>
                        setDeleteTarget({ kind: "folder", folder: group.folder })
                      }
                    >
                      <Trash2Icon aria-hidden="true" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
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

        {treeView.unfiled.length > 0 ? (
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

      <FolderDialog
        open={folderDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            setFolderDialog(null);
            setDialogError(null);
          }
        }}
        mode={folderDialog?.mode ?? "create"}
        type={type}
        initialName={folderDialogName}
        pending={dialogPending}
        error={dialogError}
        onSubmit={submitFolder}
      />

      <ListDialog
        open={listDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            setListDialog(null);
            setDialogError(null);
          }
        }}
        mode={listDialog?.mode ?? "create"}
        type={type}
        folders={folderOptions}
        initialName={
          listDialog && listDialog.mode === "rename"
            ? listDialog.list.name
            : ""
        }
        initialFolderId={
          listDialog && listDialog.mode === "rename"
            ? listDialog.list.folder_id
            : null
        }
        pending={dialogPending}
        error={dialogError}
        onCreateFolder={createFolderFromList}
        onSubmit={submitList}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={
          deleteTarget
            ? deleteTarget.kind === "folder"
              ? `Delete folder "${deleteTarget.folder.name}"?`
              : `Delete list "${deleteTarget.list.name}"?`
            : "Delete"
        }
        description={
          deleteTarget
            ? deleteTarget.kind === "folder"
              ? "Lists in this folder become unfiled. Leads/companies are kept."
              : "Leads/companies are kept. Records that belong only to this list will no longer be reachable until they are added to another list."
            : ""
        }
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        pending={deletePending}
        destructive
      />
    </nav>
  );
}
