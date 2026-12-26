"use client";

import {
  useEffect,
  useMemo,
  type CSSProperties,
} from "react";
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
 * The selection column's cell size. `w-12` alone is only a hint in the auto
 * table layout, so a crowded table shrinks the column to the checkbox plus
 * one padding, leaving no margin beside it; `min-w-12` is the floor the
 * browser honours, keeping the checkbox inset on both sides.
 */
const SELECT_CELL_CLASS = "w-12 min-w-12";

/**
 * The frozen columns' shared look. A sticky cell needs its own opaque
 * background, or the cells scrolling underneath would show through. The hover
 * tint is the opaque `accent` (not the row's translucent `muted/50`), both to
 * stay opaque and to match the editable cells' own hover.
 */
const FROZEN_HEAD_CLASS = "sticky z-20 bg-muted";
const FROZEN_CELL_CLASS = "sticky z-10 bg-card group-hover:bg-accent";
/** The rendered width of the checkbox column, which is pinned at `left: 0`. */
const SELECT_COLUMN_WIDTH = "3rem";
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
  /** Applies a new page size from the footer picker. */
  onPageSizeChange: (pageSize: number) => void;
  /** Replaces the footer picker's shared sizes. */
  pageSizeOptions?: readonly number[];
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
}

export function DataTable<TData>({
  columns,
  meta,
  data,
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions,
  emptyMessage,
  getRowId,
  selection,
  frozenColumn,
  rowReorder,
}: DataTableProps<TData>) {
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

  return (
    <div ref={setContainerRef} className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="border-b border-border bg-muted hover:bg-accent"
              >
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    scope="col"
                    className={cn(
                      header.column.id === "__select"
                        ? SELECT_CELL_CLASS
                        : undefined,
                      frozenCellClass(header.column.id, "head"),
                    )}
                    style={frozenCellStyle(header.column.id)}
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
                  {...getRowProps(row.id)}
                  className={cn(
                    "group",
                    draggingId === row.id && "bg-muted",
                  )}
                >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          cell.column.id === "__select"
                            ? SELECT_CELL_CLASS
                            : undefined,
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
      </div>
      <TablePagination
        page={currentPage}
        pageCount={pageCount}
        pageSize={pageSize}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        pageSizeOptions={pageSizeOptions}
      />
    </div>
  );
}
