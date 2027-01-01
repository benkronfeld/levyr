"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRightIcon, PlusIcon } from "lucide-react";

import { EmptyState } from "@/components/common/empty-state";
import {
  useRowReorder,
  type RowReorderAnchor,
} from "@/components/common/use-row-reorder";
import { Button } from "@/components/ui/button";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { mergeRowOrder } from "@/lib/lists/member-order-schema";
import { moveIdAfter, moveIdBefore } from "@/lib/lists/reorder";
import { templateBodyText } from "@/lib/templates/body";
import { formatTemplateDate } from "@/lib/templates/format";
import type { TemplateRow } from "@/lib/templates/types";
import { cn } from "@/lib/utils";

const GENERIC_ERROR = "Something went wrong. Try again.";

interface TemplatesWorkspaceProps {
  templates: TemplateRow[];
}

/**
 * The template list is its own order: the first row is the default template
 * (and the one the sequence wizard pre-selects). Dragging a row rewrites the
 * whole order through the reorder endpoint, using the same live preview and
 * FLIP slide as the People/Companies tables.
 */
export function TemplatesWorkspace({ templates }: TemplatesWorkspaceProps) {
  const router = useRouter();
  const [order, setOrder] = useState<string[] | null>(null);
  const [reorderPending, setReorderPending] = useState(false);
  const [reorderError, setReorderError] = useState<string | null>(null);

  // The saved order (or the natural newest-first order). The drag hook works
  // from this base; its live preview order is applied below.
  const baseIds = useMemo(
    () => mergeRowOrder(templates.map((template) => template.id), order),
    [templates, order],
  );

  const { setContainerRef, draggingId, previewOrder, getRowProps } =
    useRowReorder({
      ids: baseIds,
      onReorder: handleReorder,
      disabled: reorderPending,
    });

  const orderedTemplates = useMemo(() => {
    const byId = new Map(templates.map((template) => [template.id, template]));
    return mergeRowOrder(baseIds, previewOrder)
      .map((id) => byId.get(id))
      .filter((template): template is TemplateRow => template !== undefined);
  }, [baseIds, templates, previewOrder]);

  const defaultTemplateId = orderedTemplates[0]?.id ?? null;

  async function handleReorder(movedId: string, anchor: RowReorderAnchor) {
    const ids = orderedTemplates.map((template) => template.id);

    let next: string[];
    try {
      next =
        "beforeId" in anchor
          ? moveIdBefore(ids, movedId, anchor.beforeId)
          : moveIdAfter(ids, movedId, anchor.afterId);
    } catch {
      return;
    }

    // Show the new order immediately; the refresh below confirms it.
    setOrder(next);
    setReorderPending(true);
    setReorderError(null);

    try {
      const response = await fetch("/api/templates/reorder", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ ids: next }),
      });

      if (!response.ok) {
        setOrder(null);
        setReorderError(await friendlyApiErrorResponse(response));
        return;
      }

      router.refresh();
    } catch {
      setOrder(null);
      setReorderError(GENERIC_ERROR);
    } finally {
      setReorderPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-[3.0625rem] border-b border-border pb-3">
        <h1 className="text-lg font-medium tracking-tight text-foreground">Templates</h1>
        <Button asChild variant="brand" className="ml-auto shrink-0 pr-[15.17px] pl-[12.16px] has-[>svg]:pr-[15.17px] has-[>svg]:pl-[12.16px]">
          <Link href="/sequences/templates/new" prefetch={true}>
            <PlusIcon aria-hidden="true" />
            Create template
          </Link>
        </Button>
      </div>

      {reorderError !== null ? (
        <p role="alert" className="text-sm text-destructive">
          {reorderError}
        </p>
      ) : null}

      {orderedTemplates.length === 0 ? (
        <EmptyState title="No templates yet" />
      ) : (
        <div ref={setContainerRef} className="flex flex-col">
          <div className="flex items-center gap-8 pr-3 pb-2 text-xs font-medium tracking-wide text-muted-foreground">
            <span className="min-w-0 flex-1">Email template</span>
            <span className="-mr-8 hidden w-[111px] shrink-0 sm:block">Created</span>
            <span aria-hidden="true" className="size-4 shrink-0" />
          </div>
          <ul className="flex flex-col divide-y divide-border">
            {orderedTemplates.map((template) => (
              <li
                key={template.id}
                {...getRowProps(template.id)}
                // Only the divider the row already has turns white.
                className={cn(
                  draggingId === template.id && "border-foreground",
                )}
              >
                <Link
                  href={`/sequences/templates/${template.id}`}
                  prefetch={true}
                  className="group -ml-3 flex items-center gap-8 rounded-md px-3 py-4 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="min-w-0 truncate text-xl font-medium tracking-tight text-foreground">
                        {template.name}
                      </p>
                      {template.id === defaultTemplateId ? (
                        <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                          Default
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 truncate text-sm text-muted-foreground">
                      {templateBodyText(template.body) || "—"}
                    </p>
                  </div>
                  <span className="-mr-8 hidden w-[111px] shrink-0 text-sm text-muted-foreground sm:block">
                    {formatTemplateDate(template.created_at)}
                  </span>
                  <ChevronRightIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground/80 transition-transform group-hover:translate-x-0.5"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
