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

export interface CompanyColumnActions {
  onSaveField: CompanyFieldSave;
  allTags: Tag[];
  /** Single-click on the name opens the row's profile card. */
  onOpenCompany?: (company: CompanyRow) => void;
  /** Autofill values keyed `${rowId}:${field}`, shown over the server row. */
  autofillValues?: ReadonlyMap<string, string>;
  /** Autofill notices keyed `${rowId}:${field}` (for example "Not found"). */
  autofillNotices?: ReadonlyMap<string, string>;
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
  return <span className="text-muted-foreground">—</span>;
}

/** Company columns; sorting is disabled everywhere (newest-first is fixed). */
export function createCompanyColumns(
  actions: CompanyColumnActions,
): ColumnDef<CompanyRow, unknown>[] {
  return [
    {
      id: "name",
      accessorFn: (company) => company.name,
      header: "Company Name",
      enableSorting: false,
      cell: ({ row }) => (
        <EditableCell
          value={row.original.name}
          fieldLabel="company name"
          rowLabel={row.original.name}
          onSave={(value) => actions.onSaveField(row.original.id, "name", value)}
          validate={(value) => validateField("name", value)}
          maxLength={200}
          displayClassName="font-medium text-foreground"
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
        const transient = actions.autofillValues?.get(
          `${row.original.id}:website`,
        );
        const notice =
          actions.autofillNotices?.get(`${row.original.id}:website`) ?? null;
        const website = row.original.website ?? transient ?? null;

        if (website === null || website === "") {
          return notice === null ? (
            <EmptyCell />
          ) : (
            <span className="text-muted-foreground">{notice}</span>
          );
        }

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
      cell: ({ row }) => {
        const transient = actions.autofillValues?.get(
          `${row.original.id}:location`,
        );
        const notice =
          actions.autofillNotices?.get(`${row.original.id}:location`) ?? null;

        return (
          <EditableCell
            value={row.original.location ?? transient ?? ""}
            fieldLabel="location"
            rowLabel={row.original.name}
            onSave={(value) =>
              actions.onSaveField(row.original.id, "location", value)
            }
            validate={(value) => validateField("location", value)}
            maxLength={200}
            placeholder="City, state"
            notice={notice}
          />
        );
      },
    },
    {
      id: "size",
      accessorFn: (company) => company.size,
      header: "Size",
      enableSorting: false,
      cell: ({ row }) => {
        const transient = actions.autofillValues?.get(
          `${row.original.id}:size`,
        );
        const notice =
          actions.autofillNotices?.get(`${row.original.id}:size`) ?? null;

        return (
          <EditableCell
            value={row.original.size ?? transient ?? ""}
            fieldLabel="size"
            rowLabel={row.original.name}
            onSave={(value) =>
              actions.onSaveField(row.original.id, "size", value)
            }
            validate={(value) => validateField("size", value)}
            maxLength={100}
            placeholder="e.g. 10-50"
            notice={notice}
          />
        );
      },
    },
    {
      id: "tags",
      accessorFn: (company) => company.tags.map((tag) => tag.name).join(", "),
      header: "Custom Tags",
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
