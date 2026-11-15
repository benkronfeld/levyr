"use client";

import { useMemo } from "react";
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

export interface DataTableSelection<TData> {
  selected: ReadonlySet<string>;
  onChange: (ids: Set<string>) => void;
  /** Accessible name for a row's checkbox. */
  getRowLabel: (row: TData) => string;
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
}: DataTableProps<TData>) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const pagination = useMemo(
    () => ({ pageIndex: page - 1, pageSize }),
    [page, pageSize],
  );

  const allColumns = useMemo<ColumnDef<TData, unknown>[]>(() => {
    if (selection === undefined) return columns;

    const selectColumn: ColumnDef<TData, unknown> = {
      id: "__select",
      enableSorting: false,
      header: ({ table }) => {
        const rows = table.getRowModel().rows;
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
      cell: ({ row }) => (
        <Checkbox
          aria-label={`Select ${selection.getRowLabel(row.original)}`}
          checked={selection.selected.has(row.id)}
          onCheckedChange={(checked) => {
            const next = new Set(selection.selected);
            if (checked === true) next.add(row.id);
            else next.delete(row.id);
            selection.onChange(next);
          }}
        />
      ),
    };

    return [selectColumn, ...columns];
  }, [columns, selection]);

  // TanStack Table is a required, manual-pagination data source; its API
  // cannot be memoized by React Compiler, so skipping this component is fine.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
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

  return (
    <div className="space-y-3">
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
                    className={header.column.id === "__select" ? "w-12" : undefined}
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
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={cell.column.id === "__select" ? "w-12" : undefined}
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
