"use client";

import {
  useCallback,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  createDragPreview,
  REORDER_ANIMATION_ID,
  REORDER_DURATION_MS,
  type DragPreview,
} from "@/lib/drag-preview";
import { moveIdAfter, moveIdBefore } from "@/lib/lists/reorder";
import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";

/** Exactly one insertion anchor: immediately before or after a row id. */
export type RowReorderAnchor = { beforeId: string } | { afterId: string };

/** Native pointer drag handlers a reorderable row spreads onto its element. */
export interface RowReorderRowProps {
  "data-drag-row": string;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onDragStart: (event: ReactDragEvent<HTMLElement>) => void;
}

export interface RowReorderOptions {
  /** Every reorderable row id in display order. */
  ids: readonly string[];
  /** Called on drop with the dragged row id and the insertion anchor. */
  onReorder: (movedId: string, anchor: RowReorderAnchor) => void;
  /** When true rows do not start a drag. */
  disabled?: boolean;
}

interface RowDragSession {
  id: string;
  ids: string[];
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

/**
 * Pointer-drag row reordering with a live preview order and a FLIP slide.
 *
 * Shared by the People/Companies tables and the Templates list so both feel
 * identical: pressing a row and moving past a small threshold creates an
 * opaque clone that follows the pointer while the rows reorder live underneath
 * (200 ms ease-out), and a plain click stays a click. Touch is not a drag
 * source, matching the tables.
 *
 * `setContainerRef` must be attached to the element that wraps every row
 * carrying `data-drag-row`; the FLIP effect queries that subtree.
 */
export function useRowReorder({
  ids,
  onReorder,
  disabled = false,
}: RowReorderOptions) {
  const dragSessionRef = useRef<RowDragSession | null>(null);
  const currentOrderRef = useRef<string[]>([]);
  const containerRef = useRef<HTMLElement | null>(null);
  const idsRef = useRef<string[]>([...ids]);
  const flipPositionsRef = useRef<Map<string, number> | null>(null);
  // The active session's cleanup, so an unmount mid-drag cannot leave window
  // listeners, body styles, or a preview behind.
  const activeCleanupRef = useRef<(() => void) | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  // Live order while a row is dragged: the rows themselves move as the pointer
  // crosses midpoints, so the user sees the dragged row take its new place.
  const [previewOrder, setPreviewOrder] = useState<string[] | null>(null);

  useIsomorphicLayoutEffect(() => {
    idsRef.current = [...ids];
  });

  const setContainerRef = useCallback((node: HTMLElement | null) => {
    containerRef.current = node;
  }, []);

  useIsomorphicLayoutEffect(() => {
    return () => {
      activeCleanupRef.current?.();
      activeCleanupRef.current = null;
    };
  }, []);

  /**
   * FLIP: animate rows from their pre-reorder positions to their new layout so
   * a live reorder slides vertically instead of jumping. Runs before paint.
   */
  useIsomorphicLayoutEffect(() => {
    const before = flipPositionsRef.current;
    flipPositionsRef.current = null;
    if (before === null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = containerRef.current;
    if (root === null) return;

    for (const element of root.querySelectorAll<HTMLElement>(
      "[data-drag-row]",
    )) {
      const id = element.dataset.dragRow;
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
  }, [previewOrder]);

  function captureFlipPositions() {
    const root = containerRef.current;
    if (root === null) return;
    const positions = new Map<string, number>();
    for (const element of root.querySelectorAll<HTMLElement>(
      "[data-drag-row]",
    )) {
      const id = element.dataset.dragRow;
      if (id !== undefined) {
        positions.set(id, element.getBoundingClientRect().top);
      }
    }
    flipPositionsRef.current = positions;
  }

  function handlePointerDown(
    event: ReactPointerEvent<HTMLElement>,
    rowId: string,
  ) {
    if (
      disabled ||
      event.button !== 0 ||
      event.pointerType === "touch" ||
      dragSessionRef.current !== null
    ) {
      return;
    }

    // A press inside a form control is text selection or a checkbox press.
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(
        "input, textarea, select, [contenteditable='true'], [role='checkbox']",
      ) !== null
    ) {
      return;
    }

    const session: RowDragSession = {
      id: rowId,
      ids: [...idsRef.current],
      source: event.currentTarget,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      started: false,
      preview: null,
      listeners: null,
    };
    dragSessionRef.current = session;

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
      if (activeCleanupRef.current === cleanup) activeCleanupRef.current = null;
      setDraggingId(null);
      if (session.started) captureFlipPositions();
      setPreviewOrder(null);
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

      if (!commit) return;

      // Persist the live preview order through a neighbor anchor. The parent
      // recomputes the same final order from its pre-drag data.
      const ids = currentOrderRef.current;
      if (ids.length < 2 || sameOrder(ids, session.ids)) return;
      const index = ids.indexOf(session.id);
      if (index === -1) return;

      const anchor: RowReorderAnchor =
        index < ids.length - 1
          ? { beforeId: ids[index + 1]! }
          : { afterId: ids[index - 1]! };
      onReorder(session.id, anchor);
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
        setDraggingId(session.id);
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
      const targetRow =
        over instanceof Element
          ? over.closest<HTMLElement>("[data-drag-row]")
          : null;
      if (targetRow === null) return;

      const targetId = targetRow.dataset.dragRow;
      if (targetId === undefined || targetId === session.id) return;

      const rect = targetRow.getBoundingClientRect();
      const after = moveEvent.clientY >= rect.top + rect.height / 2;
      const idsNow = currentOrderRef.current;
      const next = after
        ? moveIdAfter(idsNow, session.id, targetId)
        : moveIdBefore(idsNow, session.id, targetId);
      if (sameOrder(next, idsNow)) return;

      captureFlipPositions();
      currentOrderRef.current = next;
      setPreviewOrder(next);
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
    activeCleanupRef.current = cleanup;
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
  }

  function getRowProps(id: string): RowReorderRowProps {
    return {
      "data-drag-row": id,
      onPointerDown: (event) => handlePointerDown(event, id),
      onDragStart: (event) => event.preventDefault(),
    };
  }

  return { setContainerRef, draggingId, previewOrder, getRowProps };
}
