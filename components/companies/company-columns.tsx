"use client";

import type { ColumnDef } from "@tanstack/react-table";

import { ContactAvatar } from "@/components/common/contact-avatar";
import { EditableCell } from "@/components/common/editable-cell";
import { TagsCell } from "@/components/tags/tags-cell";
import { fallbackCompanyLogoUrl } from "@/lib/companies/logo";
import { companyUpdateSchema } from "@/lib/companies/schema";
import type { CompanyRow, Tag } from "@/lib/companies/types";

/** Company fields that can be edited inline (website stays an external link). */
export type CompanyInlineField = "name" | "location" | "size";

export type CompanyFieldSave = (
  companyId: string,
  field: CompanyInlineField,
  value: string,
) => Promise<string | null>;

interface CompanyColumnActions {
  onSaveField: CompanyFieldSave;
  allTags: Tag[];
  /** Single-click on the name opens the row's profile card. */
  onOpenCompany?: (company: CompanyRow) => void;
}

function validateField(field: CompanyInlineField, value: string): string | null {
  const parsed = companyUpdateSchema.safeParse({ [field]: value });
  if (parsed.success) return null;
  return parsed.error.issues[0]?.message ?? "Check this value.";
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
        <EditableCell
          value={row.original.name}
          fieldLabel="company name"
          rowLabel={row.original.name}
          onSave={(value) => actions.onSaveField(row.original.id, "name", value)}
          validate={(value) => validateField("name", value)}
          maxLength={200}
          displayClassName="font-medium text-black"
          onActivate={
            actions.onOpenCompany === undefined
              ? undefined
              : () => actions.onOpenCompany?.(row.original)
          }
          leading={
            <ContactAvatar
              name={row.original.name}
              seed={row.original.id}
              kind="company"
              imageUrl={
                row.original.logo_url ??
                fallbackCompanyLogoUrl(row.original.website)
              }
            />
          }
        />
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
      cell: ({ row }) => (
        <EditableCell
          value={row.original.location ?? ""}
          fieldLabel="location"
          rowLabel={row.original.name}
          onSave={(value) =>
            actions.onSaveField(row.original.id, "location", value)
          }
          validate={(value) => validateField("location", value)}
          maxLength={200}
          placeholder="City, state"
        />
      ),
    },
    {
      id: "size",
      accessorFn: (company) => company.size,
      header: "Size",
      enableSorting: false,
      cell: ({ row }) => (
        <EditableCell
          value={row.original.size ?? ""}
          fieldLabel="size"
          rowLabel={row.original.name}
          onSave={(value) => actions.onSaveField(row.original.id, "size", value)}
          validate={(value) => validateField("size", value)}
          maxLength={100}
          placeholder="e.g. 10-50"
        />
      ),
    },
    {
      id: "tags",
      accessorFn: (company) => company.tags.map((tag) => tag.name).join(", "),
      header: "Custom tags",
      enableSorting: false,
      cell: ({ row }) => (
        <TagsCell
          entityEndpoint={`/api/companies/${row.original.id}`}
          entityLabel={row.original.name}
          tags={row.original.tags}
          allTags={actions.allTags}
        />
      ),
    },
  ];
}
