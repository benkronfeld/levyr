"use client";

import {
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { TablePagination } from "@/components/common/table-pagination";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  createDragPreview,
  REORDER_ANIMATION_ID,
  REORDER_DURATION_MS,
  type DragPreview,
} from "@/lib/drag-preview";
import { moveIdAfter, moveIdBefore } from "@/lib/lists/reorder";
import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

interface RowDragSession {
  id: string;
  ids: string[];
  source: HTMLTableRowElement;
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

export interface DataTableSelection<TData> {
  selected: ReadonlySet<string>;
  onChange: (ids: Set<string>) => void;
  /** Accessible name for a row's checkbox. */
  getRowLabel: (row: TData) => string;
  /**
   * When present, rows it rejects cannot be selected: their checkbox is
   * disabled and the header checkbox skips them. Omitted means every row is
   * selectable.
   */
  isRowSelectable?: (row: TData) => boolean;
}

/** Native HTML5 drag-and-drop reordering for a table page. */
export interface DataTableRowReorder {
  /**
   * Called with the dragged row id and the insertion anchor. `beforeId`
   * places the row immediately before that id; `afterId` immediately after.
   * Row ids are TanStack row ids, which match `getRowId` when it is supplied.
   */
  onReorder: (
    movedId: string,
    anchor: { beforeId: string } | { afterId: string },
  ) => void;
  /** When true rows do not start a drag. */
  disabled?: boolean;
}

interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[];
  data: TData[];
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  emptyMessage: string;
  getRowId?: (row: TData) => string;
  /** When present, a leading checkbox column selects rows on this page. */
  selection?: DataTableSelection<TData>;
  /**
   * When present, rows on this page can be dragged to reorder them. The table
   * gains no extra column or control; the row itself is the drag source.
   */
  rowReorder?: DataTableRowReorder;
}

export function DataTable<TData>({
  columns,
  data,
  page,
  pageSize,
  total,
  onPageChange,
  emptyMessage,
  getRowId,
  selection,
  rowReorder,
}: DataTableProps<TData>) {
  const dragSessionRef = useRef<RowDragSession | null>(null);
  const currentOrderRef = useRef<string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const flipPositionsRef = useRef<Map<string, number> | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  // Live order while a row is dragged: the rows themselves move as the pointer
  // crosses midpoints, so the user sees the dragged row take its new place.
  const [previewOrder, setPreviewOrder] = useState<string[] | null>(null);
  const reorderEnabled =
    rowReorder !== undefined && rowReorder.disabled !== true;

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const pagination = useMemo(
    () => ({ pageIndex: page - 1, pageSize }),
    [page, pageSize],
  );

  const displayData = useMemo(() => {
    const rowId = getRowId;
    if (previewOrder === null || rowId === undefined) return data;
    const byId = new Map(data.map((row) => [rowId(row), row]));
    const ordered = previewOrder
      .map((id) => byId.get(id))
      .filter((row): row is TData => row !== undefined);
    const seen = new Set(previewOrder);
    return [...ordered, ...data.filter((row) => !seen.has(rowId(row)))];
  }, [data, getRowId, previewOrder]);

  const allColumns = useMemo<ColumnDef<TData, unknown>[]>(() => {
    const leading: ColumnDef<TData, unknown>[] = [];

    if (selection !== undefined) {
      const isSelectable = (row: TData) =>
        selection.isRowSelectable?.(row) !== false;

      const selectColumn: ColumnDef<TData, unknown> = {
        id: "__select",
        enableSorting: false,
        header: ({ table }) => {
          const rows = table
            .getRowModel()
            .rows.filter((row) => isSelectable(row.original));
          const selectedCount = rows.filter((row) =>
            selection.selected.has(row.id),
          ).length;
          const allSelected = rows.length > 0 && selectedCount === rows.length;

          return (
            <Checkbox
              aria-label="Select all rows on this page"
              checked={
                allSelected ? true : selectedCount > 0 ? "indeterminate" : false
              }
              disabled={rows.length === 0}
              onCheckedChange={(checked) => {
                const next = new Set(selection.selected);
                for (const row of rows) {
                  if (checked === true) next.add(row.id);
                  else next.delete(row.id);
                }
                selection.onChange(next);
              }}
            />
          );
        },
        cell: ({ row }) => {
          const selectable = isSelectable(row.original);
          return (
            <Checkbox
              aria-label={`Select ${selection.getRowLabel(row.original)}`}
              checked={selection.selected.has(row.id)}
              disabled={!selectable}
              onCheckedChange={(checked) => {
                const next = new Set(selection.selected);
                if (checked === true) next.add(row.id);
                else next.delete(row.id);
                selection.onChange(next);
              }}
            />
          );
        },
      };

      leading.push(selectColumn);
    }

    return leading.length === 0 ? columns : [...leading, ...columns];
  }, [columns, selection]);

  // TanStack Table is a required, manual-pagination data source; its API
  // cannot be memoized by React Compiler, so skipping this component is fine.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: displayData,
    columns: allColumns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualFiltering: true,
    manualSorting: true,
    enableSorting: false,
    pageCount,
    state: { pagination },
    getRowId: getRowId ? (row) => getRowId(row) : undefined,
  });

  /**
   * FLIP: animate rows from their pre-reorder positions to their new layout so
   * a live reorder slides vertically instead of jumping. Runs before paint.
   */
  useIsomorphicLayoutEffect(() => {
    const before = flipPositionsRef.current;
    flipPositionsRef.current = null;
    if (before === null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = rootRef.current;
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
    const root = rootRef.current;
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

  /**
   * Pointer-based row reorder. Pressing a row and moving past a small threshold
   * creates an opaque clone that follows the pointer while the table reorders
   * live underneath. A plain click stays a click.
   */
  function handleRowPointerDown(
    event: ReactPointerEvent<HTMLTableRowElement>,
    rowId: string,
  ) {
    if (
      !reorderEnabled ||
      rowReorder === undefined ||
      event.button !== 0 ||
      event.pointerType === "touch" ||
      dragSessionRef.current !== null
    ) {
      return;
    }
    const reorder = rowReorder;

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
      ids: table.getRowModel().rows.map((row) => row.id),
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

      const anchor =
        index < ids.length - 1
          ? { beforeId: ids[index + 1]! }
          : { afterId: ids[index - 1]! };
      reorder.onReorder(session.id, anchor);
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
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
  }

  return (
    <div ref={rootRef} className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="border-b border-gray-200 bg-gray-50 hover:bg-gray-50"
              >
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    scope="col"
                    className={
                      header.column.id === "__select" ? "w-12" : undefined
                    }
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length > 0 ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-drag-row={row.id}
                  onPointerDown={(event) =>
                    handleRowPointerDown(event, row.id)
                  }
                  onDragStart={(event) => event.preventDefault()}
                  className={
                    draggingId === row.id ? "bg-gray-50" : undefined
                  }
                >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={
                          cell.column.id === "__select" ? "w-12" : undefined
                        }
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                </TableRow>
              ))
            ) : (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={Math.max(allColumns.length, 1)}
                  className="h-24 text-center text-sm text-gray-600"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <TablePagination
        page={page}
        pageCount={pageCount}
        total={total}
        onPageChange={onPageChange}
      />
    </div>
  );
}
