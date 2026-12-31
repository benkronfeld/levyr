"use client";

import type { ColumnDef, RowData, Table } from "@tanstack/react-table";

import { CompanyAvatar } from "@/components/common/company-avatar";
import { EditableCell } from "@/components/common/editable-cell";
import { PriorityCell } from "@/components/leads/priority-cell";
import { TagsCell } from "@/components/tags/tags-cell";
import { companyUpdateSchema } from "@/lib/companies/schema";
import type { CompanyRow, Tag } from "@/lib/companies/types";
import { sanitizeInput } from "@/lib/leads/format-input";

/** Company fields that can be edited inline (website stays an external link). */
export type CompanyInlineField =
  | "name"
  | "location"
  | "industry"
  | "size"
  | "linkedin_url"
  | "priority";

export type CompanyFieldSave = (
  companyId: string,
  field: CompanyInlineField,
  /** null clears the priority. */
  value: string | null,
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

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- must match the library's declaration
  interface TableMeta<TData extends RowData> {
    companies?: CompanyColumnActions;
  }
}

/** The page's handlers and lookups, handed to the table as `meta.companies`. */
function actionsOf(table: Table<CompanyRow>): CompanyColumnActions {
  const actions = table.options.meta?.companies;
  if (actions === undefined) {
    throw new Error("companyColumns needs meta.companies");
  }
  return actions;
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

/**
 * Company columns; sorting is disabled everywhere (newest-first is fixed).
 * Constant, so no re-render remounts a cell and drops an open editor.
 */
export const companyColumns: ColumnDef<CompanyRow, unknown>[] = [
  {
    id: "name",
    accessorFn: (company) => company.name,
    header: "Company Name",
    enableSorting: false,
    cell: ({ row, table }) => {
      const actions = actionsOf(table);

      return (
        <EditableCell
          value={row.original.name}
          fieldLabel="company name"
          rowLabel={row.original.name}
          onSave={(value) => actions.onSaveField(row.original.id, "name", value)}
          validate={(value) => validateField("name", value)}
          maxLength={200}
          card
          displayClassName="truncate font-medium"
          onActivate={
            actions.onOpenCompany === undefined
              ? undefined
              : () => actions.onOpenCompany?.(row.original)
          }
          leading={
            <CompanyAvatar
              company={row.original}
              className="rounded-md [&_img]:rounded-md"
            />
          }
        />
      );
    },
  },
  {
    id: "website",
    accessorFn: (company) => company.website,
    header: "Website",
    enableSorting: false,
    cell: ({ row, table }) => {
      const actions = actionsOf(table);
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
    cell: ({ row, table }) => {
      const actions = actionsOf(table);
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
    id: "industry",
    accessorFn: (company) => company.industry,
    header: "Industry",
    enableSorting: false,
    cell: ({ row, table }) => {
      const actions = actionsOf(table);
      const transient = actions.autofillValues?.get(
        `${row.original.id}:industry`,
      );
      const notice =
        actions.autofillNotices?.get(`${row.original.id}:industry`) ?? null;

      return (
        <EditableCell
          value={row.original.industry ?? transient ?? ""}
          fieldLabel="industry"
          rowLabel={row.original.name}
          onSave={(value) =>
            actions.onSaveField(row.original.id, "industry", value)
          }
          validate={(value) => validateField("industry", value)}
          maxLength={100}
          placeholder="e.g. Fintech"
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
    cell: ({ row, table }) => {
      const actions = actionsOf(table);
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
    id: "linkedin_url",
    accessorFn: (company) => company.linkedin_url,
    header: "LinkedIn",
    enableSorting: false,
    cell: ({ row, table }) => {
      const actions = actionsOf(table);
      const transient = actions.autofillValues?.get(
        `${row.original.id}:linkedin_url`,
      );
      const notice =
        actions.autofillNotices?.get(`${row.original.id}:linkedin_url`) ??
        null;
      const url = row.original.linkedin_url ?? transient ?? null;

      // Empty: double-click to paste a company page URL. Filled: the anchor
      // opens the page on click.
      if (url === null || url === "") {
        return (
          <EditableCell
            value=""
            fieldLabel="LinkedIn URL"
            rowLabel={row.original.name}
            onSave={(value) =>
              actions.onSaveField(row.original.id, "linkedin_url", value)
            }
            validate={(value) => validateField("linkedin_url", value)}
            format={(value) => sanitizeInput("linkedin_url", value)}
            maxLength={500}
            placeholder="linkedin.com/company/name"
            notice={notice}
          />
        );
      }

      return (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-brand underline-offset-4 hover:underline"
        >
          LinkedIn
        </a>
      );
    },
  },
  {
    accessorKey: "priority",
    header: "Priority",
    enableSorting: false,
    cell: ({ row, table }) => {
      const { onSaveField } = actionsOf(table);

      return (
        <PriorityCell
          priority={row.original.priority}
          leadName={row.original.name}
          onSelect={(priority) =>
            onSaveField(row.original.id, "priority", priority)
          }
        />
      );
    },
  },
  {
    id: "tags",
    accessorFn: (company) => company.tags.map((tag) => tag.name).join(", "),
    header: "Tags",
    enableSorting: false,
    cell: ({ row, table }) => {
      const actions = actionsOf(table);

      return (
        <TagsCell
          entityEndpoint={`/api/companies/${row.original.id}`}
          entityLabel={row.original.name}
          tags={row.original.tags}
          allTags={actions.allTags}
        />
      );
    },
  },
];
