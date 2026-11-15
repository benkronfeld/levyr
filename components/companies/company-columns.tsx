"use client";

import type { ColumnDef } from "@tanstack/react-table";

import { CompanyRowActions } from "@/components/companies/company-row-actions";
import { Badge } from "@/components/ui/badge";
import type { CompanyRow } from "@/lib/companies/types";

interface CompanyColumnActions {
  onEdit: (company: CompanyRow) => void;
  onManageTags: (company: CompanyRow) => void;
}

function websiteLabel(value: string): string {
  return value.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

function EmptyCell() {
  return <span className="text-gray-500">—</span>;
}

/** Company columns; sorting is disabled everywhere (newest-first is fixed). */
export function createCompanyColumns(
  actions: CompanyColumnActions,
): ColumnDef<CompanyRow, unknown>[] {
  return [
    {
      id: "name",
      accessorFn: (company) => company.name,
      header: "Company name",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="font-medium text-black">{row.original.name}</span>
      ),
    },
    {
      id: "website",
      accessorFn: (company) => company.website,
      header: "Website",
      enableSorting: false,
      cell: ({ row }) => {
        const website = row.original.website;
        if (website === null || website === "") return <EmptyCell />;
        return (
          <a
            href={website}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand hover:text-brand-hover hover:underline"
          >
            {websiteLabel(website)}
          </a>
        );
      },
    },
    {
      id: "location",
      accessorFn: (company) => company.location,
      header: "Location",
      enableSorting: false,
      cell: ({ row }) => row.original.location ?? <EmptyCell />,
    },
    {
      id: "size",
      accessorFn: (company) => company.size,
      header: "Size",
      enableSorting: false,
      cell: ({ row }) => row.original.size ?? <EmptyCell />,
    },
    {
      id: "tags",
      accessorFn: (company) => company.tags.map((tag) => tag.name).join(", "),
      header: "Custom tags",
      enableSorting: false,
      cell: ({ row }) => {
        const tags = row.original.tags;
        if (tags.length === 0) return <EmptyCell />;
        return (
          <div className="flex flex-wrap gap-1">
            {tags.map((tag) => (
              <Badge key={tag.id} variant="secondary" className="font-normal">
                {tag.name}
              </Badge>
            ))}
          </div>
        );
      },
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <CompanyRowActions
            company={row.original}
            onEdit={actions.onEdit}
            onManageTags={actions.onManageTags}
          />
        </div>
      ),
    },
  ];
}
