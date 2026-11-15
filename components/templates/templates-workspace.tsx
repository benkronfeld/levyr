"use client";

import Link from "next/link";
import { ChevronRightIcon, PlusIcon } from "lucide-react";

import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { templateBodyText } from "@/lib/templates/body";
import { formatTemplateDate } from "@/lib/templates/format";
import type { TemplateRow } from "@/lib/templates/types";

interface TemplatesWorkspaceProps {
  templates: TemplateRow[];
}

export function TemplatesWorkspace({ templates }: TemplatesWorkspaceProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-200 pb-3">
        <h1 className="text-lg font-medium tracking-tight text-black">Templates</h1>
        <Button asChild variant="brand" className="ml-auto shrink-0">
          <Link href="/sequences/templates/new">
            <PlusIcon aria-hidden="true" />
            Add template
          </Link>
        </Button>
      </div>

      {templates.length === 0 ? (
        <EmptyState
          title="No templates yet"
          description="Add one with the button above."
        />
      ) : (
        <div className="flex flex-col">
          <div className="flex items-center gap-8 px-2 pb-2 text-xs font-medium tracking-wide text-gray-500">
            <span className="min-w-0 flex-1">Email template</span>
            <span className="w-28 shrink-0">Created</span>
            <span aria-hidden="true" className="size-4 shrink-0" />
          </div>
          <ul className="flex flex-col divide-y divide-gray-200">
            {templates.map((template) => {
              const bodyPreview = templateBodyText(template.body);

              return (
                <li key={template.id}>
                  <Link
                    href={`/sequences/templates/${template.id}`}
                    className="group flex items-center gap-8 rounded-md px-2 py-4 hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xl font-medium tracking-tight text-black">
                        {template.name}
                      </p>
                      {bodyPreview !== "" ? (
                        <p className="mt-1 truncate text-sm text-gray-500">
                          {bodyPreview}
                        </p>
                      ) : null}
                    </div>
                    <span className="w-28 shrink-0 text-sm text-gray-500">
                      {formatTemplateDate(template.created_at)}
                    </span>
                    <ChevronRightIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
