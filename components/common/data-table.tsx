"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Trash2Icon } from "lucide-react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowData,
  type TableMeta,
} from "@tanstack/react-table";
import { TablePagination } from "@/components/common/table-pagination";
import { useRowReorder } from "@/components/common/use-row-reorder";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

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

/**
 * The selection column: 12px of clear space left of the checkbox and 13px right
 * of it (Ben, 2026-12-31). The extra half pixel of right padding offsets the
 * divider that frozen cells draw inside their right edge. `min-w` is the floor a
 * crowded auto-layout table honours.
 */
const SELECT_CELL_CLASS =
  "w-[42px] min-w-[42px] pl-0 pr-[1.5px] text-center [&:has([role=checkbox])]:pr-[1.5px]";

/**
 * The frozen columns' shared look. A sticky cell needs its own opaque
 * background, or the cells scrolling underneath would show through. The hover
 * tint is the opaque `accent` (not the row's translucent `muted/50`), both to
 * stay opaque and to match the editable cells' own hover.
 */
const FROZEN_HEAD_CLASS = "sticky z-20 bg-muted";
const FROZEN_CELL_CLASS = "sticky z-10 bg-card group-hover:bg-accent";
/** The rendered width of the checkbox column, which is pinned at `left: 0`. */
const SELECT_COLUMN_WIDTH = "42px";
/**
 * A hairline on a frozen cell's trailing edge, in place of its scrolled column
 * border. Preflight sets `border-collapse: collapse`, so a cell's `border-l` is
 * painted by the table at the grid position and does not travel with a sticky
 * cell; the cell's own inset box-shadow does, so every frozen cell carries one
 * to keep each internal divider visible at every horizontal scroll position.
 */
const FROZEN_EDGE_CLASS = "shadow-[inset_-1px_0_0_var(--border)]";

declare module "@tanstack/react-table" {
  interface TableMeta<TData extends RowData> {
    selection?: DataTableSelection<TData>;
  }
}

/** The leading checkbox column; its state comes from table meta. */
function selectColumn<TData>(): ColumnDef<TData, unknown> {
  const isSelectable = (
    selection: DataTableSelection<TData>,
    row: TData,
  ) => selection.isRowSelectable?.(row) !== false;

  return {
    id: "__select",
    enableSorting: false,
    header: ({ table }) => {
      const selection = table.options.meta?.selection;
      if (selection === undefined) return null;
      const rows = table
        .getRowModel()
        .rows.filter((row) => isSelectable(selection, row.original));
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
    cell: ({ row, table }) => {
      const selection = table.options.meta?.selection;
      if (selection === undefined) return null;
      return (
        <Checkbox
          aria-label={`Select ${selection.getRowLabel(row.original)}`}
          checked={selection.selected.has(row.id)}
          disabled={!isSelectable(selection, row.original)}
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
}

interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[];
  /**
   * What the cells need beyond their row (handlers, lookups). Cells read it
   * from `table.options.meta`, which lets `columns` stay constant.
   */
  meta?: TableMeta<TData>;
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
   * Id of the leading data column to keep visible while the table scrolls
   * sideways. The checkbox column, when present, is pinned with it. Only the
   * first data column can be passed: its left offset is fixed, and a column
   * after it would need a measured width.
   */
  frozenColumn?: string;
  /**
   * When present, rows on this page can be dragged to reorder them. The table
   * gains no extra column or control; the row itself is the drag source.
   */
  rowReorder?: DataTableRowReorder;
  /**
   * Actions that take over the header row while any row is selected, from
   * the left in the order given. They cover the titles and column lines.
   */
  headerActions?: Record<string, ReactNode>;
  /**
   * Spreads the table across its frame: content stays left-aligned at the
   * checkbox's margin, and every column gets the same room to the right of its
   * longest content. Hovering a cell also greys the whole of it (People and
   * Companies).
   */
  evenColumns?: boolean;
}

/** The checkbox's side margin: every column's left one, and the least right. */
const MIN_COLUMN_PAD = 12;
const COLUMN_PAD_CLASS = "pr-(--col-pad,0.75rem)";

/** Shares the frame's spare width equally among the data columns' right sides. */
function evenPadding(frame: HTMLElement) {
  const table = frame.querySelector("table");
  const columns = frame.querySelectorAll(
    'thead th[data-column]:not([data-column="__select"])',
  ).length;
  if (table === null || columns === 0) return;
  // Measured shrunk to its content at the least margin.
  frame.style.setProperty("--col-pad", `${MIN_COLUMN_PAD}px`);
  table.style.width = "auto";
  const spare = frame.clientWidth - table.getBoundingClientRect().width;
  table.style.width = "";
  if (spare <= 0) return;
  frame.style.setProperty(
    "--col-pad",
    `${MIN_COLUMN_PAD + spare / columns}px`,
  );
}

/** Columns whose own control hovers, never the cell around it. */
const NO_CELL_HOVER: ReadonlySet<string> = new Set(["priority", "tags"]);

const SLIDE_MS = 520;
// Eases out of the checkbox and into place, with no jump at the start.
const SLIDE_EASING = "cubic-bezier(0.45, 0, 0.15, 1)";

/**
 * Plays one slide. A slide in ends on the element's own style, so it holds
 * nothing afterwards: a held transform keeps text on its own layer, where it
 * blurs. Only a slide out holds its last frame. Skipped with reduced motion.
 */
function play(
  element: HTMLElement,
  keyframes: Keyframe[],
  onDone?: () => void,
  fill: FillMode = "backwards",
): (() => void) | undefined {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    onDone?.();
    return;
  }
  const animation = element.animate(keyframes, {
    duration: SLIDE_MS,
    easing: SLIDE_EASING,
    fill,
  });
  if (onDone) animation.onfinish = onDone;
  return () => animation.cancel();
}

/** Slides its content out from the checkbox at the start of the header row. */
function SlideFromCheckbox({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    const checkbox = element
      ?.closest("[data-table-frame]")
      ?.querySelector("thead th");
    if (element === null || !checkbox) return;
    const distance =
      checkbox.getBoundingClientRect().left -
      element.getBoundingClientRect().left;
    return play(element, [
      { transform: `translate3d(${distance}px, 0, 0)`, opacity: 0 },
      { opacity: 1, offset: 0.6 },
      { transform: "translate3d(0, 0, 0)", opacity: 1 },
    ]);
  }, []);

  return (
    <span
      ref={ref}
      className="relative z-30 flex items-center whitespace-nowrap"
    >
      {children}
    </span>
  );
}

/**
 * The row of actions on its lighter shade, both sliding out from the checkbox.
 * With `closing`, it is wiped away from the left, uncovering the titles as they
 * slide out in their turn.
 */
function ActionBar({
  closing,
  onClosed,
  children,
}: {
  closing: boolean;
  onClosed: () => void;
  children: ReactNode;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const shadeRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const shade = shadeRef.current;
    if (shade === null) return;
    return play(shade, [
      { transform: "scaleX(0)" },
      { transform: "scaleX(1)" },
    ]);
  }, []);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!closing || bar === null) return;
    return play(
      bar,
      [{ clipPath: "inset(0 0 0 0)" }, { clipPath: "inset(0 0 0 100%)" }],
      onClosed,
      "both",
    );
  }, [closing, onClosed]);

  // Over the header row, starting on the avatars' left edge. Outside the table's
  // scroller, so every action stays on screen.
  return (
    <div
      ref={barRef}
      data-action-bar
      inert={closing}
      className="pointer-events-none absolute top-0 right-0 z-30 flex h-10 items-center gap-[58px] pl-3 text-xs font-medium tracking-wide text-muted-foreground [&_button]:pointer-events-auto"
      style={{ left: SELECT_COLUMN_WIDTH }}
    >
      <span
        ref={shadeRef}
        aria-hidden="true"
        className="absolute inset-0 origin-left bg-accent"
      />
      {children}
    </div>
  );
}

/** A header-row action: an icon and word in the titles' size and weight. */
export function HeaderAction({
  className,
  ...props
}: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-sm transition-colors [&_svg]:size-[1em] [&_svg]:shrink-0 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

/**
 * The header row's Delete, with no pop-up: the first click turns it into
 * "Confirm?", the second deletes. Leaving it or pressing Escape calls it off.
 */
export function DeleteAction({
  onConfirm,
  disabled,
}: {
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  const swap =
    "transition-[opacity,translate,visibility] duration-200 ease-out motion-reduce:transition-none";

  return (
    <HeaderAction
      disabled={disabled}
      onClick={() => {
        if (armed) onConfirm();
        setArmed(!armed);
      }}
      onBlur={() => setArmed(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setArmed(false);
      }}
      className="text-destructive hover:text-red-300 focus-visible:text-red-300"
    >
      {/* Both labels hold their place, so the row never shifts. One rises out
          as the other rises in. */}
      <span className="grid *:col-start-1 *:row-start-1">
        <span
          className={cn(
            "flex items-center gap-1.5",
            swap,
            armed && "invisible -translate-y-2 opacity-0",
          )}
        >
          <Trash2Icon aria-hidden="true" />
          Delete
        </span>
        <span className={cn(swap, !armed && "invisible translate-y-2 opacity-0")}>
          Confirm?
        </span>
      </span>
    </HeaderAction>
  );
}

export function DataTable<TData>({
  columns,
  meta,
  data,
  page,
  pageSize,
  total,
  onPageChange,
  emptyMessage,
  getRowId,
  selection,
  frozenColumn,
  rowReorder,
  headerActions,
  evenColumns = false,
}: DataTableProps<TData>) {
  const frameRef = useRef<HTMLDivElement>(null);
  // After every render, and when the room or a cell's content changes without
  // one (a cell shows its new value before the table hears of it).
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (frame !== null && evenColumns) evenPadding(frame);
  });
  useEffect(() => {
    const frame = frameRef.current;
    const table = frame?.querySelector("table");
    if (!frame || !table || !evenColumns) return;
    const even = () => evenPadding(frame);
    const resized = new ResizeObserver(even);
    resized.observe(frame);
    resized.observe(table);
    const changed = new MutationObserver(even);
    changed.observe(table, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    // The web font can land after the first measure.
    void document.fonts.ready.then(() => {
      if (frame.isConnected) even();
    });
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, [evenColumns]);

  const reorderEnabled =
    rowReorder !== undefined && rowReorder.disabled !== true;

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  // Deleting the last row(s) of the final page can leave the requested page
  // past the end. Show the last real page, and fetch it if the parent owns
  // pagination.
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const pagination = useMemo(
    () => ({ pageIndex: currentPage - 1, pageSize }),
    [currentPage, pageSize],
  );

  useEffect(() => {
    if (page > pageCount) onPageChange(pageCount);
  }, [page, pageCount, onPageChange]);

  // Each cell function is rendered as a component type, so a column rebuilt on
  // re-render remounts its cells. The selection object changes every render and
  // is therefore read from table meta, not closed over here.
  const hasSelection = selection !== undefined;
  const allColumns = useMemo<ColumnDef<TData, unknown>[]>(
    () => (hasSelection ? [selectColumn<TData>(), ...columns] : columns),
    [columns, hasSelection],
  );

  function isFrozenColumn(columnId: string): boolean {
    if (frozenColumn === undefined) return false;
    return columnId === "__select"
      ? selection !== undefined
      : columnId === frozenColumn;
  }

  /** Sticky class for a frozen header or body cell, or undefined. */
  function frozenCellClass(
    columnId: string,
    surface: "head" | "body",
  ): string | undefined {
    if (!isFrozenColumn(columnId)) return undefined;
    return cn(
      surface === "head" ? FROZEN_HEAD_CLASS : FROZEN_CELL_CLASS,
      // Every frozen cell gets its own trailing hairline: collapsed borders are
      // painted at the grid position, so they scroll out from under the sticky
      // cells. The box-shadow travels with each cell instead, keeping both the
      // select/name divider and the frozen block's outer edge visible.
      FROZEN_EDGE_CLASS,
    );
  }

  /** Sticky left offset for a frozen cell, or undefined. */
  function frozenCellStyle(columnId: string): CSSProperties | undefined {
    if (!isFrozenColumn(columnId)) return undefined;
    if (columnId === "__select") return { left: 0 };
    return { left: selection !== undefined ? SELECT_COLUMN_WIDTH : 0 };
  }

  // TanStack row ids: `getRowId` when supplied, otherwise the row index. The
  // reorder hook needs the same ids before the table is built.
  const rowIds = useMemo(
    () => data.map((row, index) => (getRowId ? getRowId(row) : String(index))),
    [data, getRowId],
  );

  const { setContainerRef, draggingId, previewOrder, getRowProps } =
    useRowReorder({
      ids: rowIds,
      disabled: !reorderEnabled,
      onReorder: (movedId, anchor) => rowReorder?.onReorder(movedId, anchor),
    });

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
    meta: { ...meta, selection },
    getRowId: getRowId ? (row) => getRowId(row) : undefined,
  });

  const actionsShown =
    headerActions !== undefined &&
    selection !== undefined &&
    selection.selected.size > 0;

  // The bar outlives the selection by one slide. It keeps the actions it
  // last showed, so none greys out on the way.
  const [bar, setBar] = useState<{
    selected: ReadonlySet<string>;
    actions: Record<string, ReactNode>;
  } | null>(null);
  if (actionsShown && bar?.selected !== selection.selected) {
    setBar({ selected: selection.selected, actions: headerActions });
  }
  const closing = !actionsShown && bar !== null;
  const removeBar = useCallback(() => setBar(null), []);

  return (
    <div ref={setContainerRef} className="space-y-3">
      <div
        ref={frameRef}
        data-table-frame
        className="relative overflow-x-auto rounded-lg border border-border"
      >
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                // One colour across, frozen cells included: no hover tint.
                className="border-b border-border bg-muted hover:bg-muted"
              >
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    scope="col"
                    data-column={header.column.id}
                    className={cn(
                      header.column.id === "__select"
                        ? SELECT_CELL_CLASS
                        : evenColumns && COLUMN_PAD_CLASS,
                      frozenCellClass(header.column.id, "head"),
                      header.column.id === "__select" && bar !== null
                        ? "z-40"
                        : undefined,
                      // The checkbox's cell takes the bar's shade with it.
                      header.column.id === "__select"
                        ? "transition-colors duration-500"
                        : undefined,
                      header.column.id === "__select" && actionsShown
                        ? "bg-accent shadow-none"
                        : undefined,
                    )}
                    style={frozenCellStyle(header.column.id)}
                  >
                    {header.isPlaceholder ? null : closing &&
                      header.column.id !== "__select" ? (
                      // The bar is leaving: the titles come out again.
                      <SlideFromCheckbox>
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                      </SlideFromCheckbox>
                    ) : (
                      flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )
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
                  {...getRowProps(row.id)}
                  data-slide-id={row.id}
                  className={cn(
                    "group",
                    // Carried rows keep their look; their own lines turn white.
                    draggingId === row.id && "border-white [&>td]:border-white",
                  )}
                >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          // Positioned, so an editable cell can stretch over it.
                          "relative",
                          cell.column.id === "__select"
                            ? SELECT_CELL_CLASS
                            : evenColumns && COLUMN_PAD_CLASS,
                          evenColumns &&
                            !NO_CELL_HOVER.has(cell.column.id) &&
                            "hover:bg-accent",
                          frozenCellClass(cell.column.id, "body"),
                        )}
                        style={frozenCellStyle(cell.column.id)}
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
                  className="h-24 text-center text-sm text-muted-foreground"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        {bar !== null ? (
          <ActionBar closing={closing} onClosed={removeBar}>
            {Object.entries(headerActions ?? bar.actions).map(
              ([key, action]) => (
                <SlideFromCheckbox key={key}>
                  {closing ? bar.actions[key] : action}
                </SlideFromCheckbox>
              ),
            )}
          </ActionBar>
        ) : null}
      </div>
      <TablePagination
        page={currentPage}
        pageSize={pageSize}
        total={total}
        onPageChange={onPageChange}
      />
    </div>
  );
}
