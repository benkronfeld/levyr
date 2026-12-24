"use client";

import { useState, type FormEvent } from "react";

import { ListOption } from "@/components/lists/list-option";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { listGroups } from "@/lib/lists/tree";
import type { ListTree } from "@/lib/lists/types";

interface ListMembershipDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tree: ListTree;
  memberIds: readonly string[];
  /** How many of the selected records already belong to each list. */
  memberCounts: ReadonlyMap<string, number>;
  audience: "leads" | "companies";
  onDone: () => void;
}

const GENERIC_ERROR = "Something went wrong. Try again.";

interface ListChanges {
  add: string[];
  remove: string[];
}

/**
 * One dialog for every list membership edit. Each row is highlighted when the
 * whole selection is in that list and partially highlighted when only some of
 * it is. Saving applies the rows the user changed: a newly highlighted list is
 * added and a newly cleared one is removed in the same request.
 */
export function ListMembershipDialog({
  open,
  onOpenChange,
  tree,
  memberIds,
  memberCounts,
  audience,
  onDone,
}: ListMembershipDialogProps) {
  // Only lists the user toggled; untouched lists keep their state.
  const [changes, setChanges] = useState<ReadonlyMap<string, boolean>>(
    () => new Map(),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const groups = listGroups(tree);
  const total = memberIds.length;

  function stateFor(listId: string): boolean | "indeterminate" {
    const changed = changes.get(listId);
    if (changed !== undefined) return changed;
    const count = memberCounts.get(listId) ?? 0;
    if (count === 0) return false;
    return count >= total ? true : "indeterminate";
  }

  function listChanges(): ListChanges {
    const result: ListChanges = { add: [], remove: [] };
    for (const [listId, checked] of changes) {
      const count = memberCounts.get(listId) ?? 0;
      if (checked) {
        if (count < total) result.add.push(listId);
      } else if (count > 0) {
        result.remove.push(listId);
      }
    }
    return result;
  }

  function toggleList(listId: string, checked: boolean) {
    setChanges((current) => {
      const next = new Map(current);
      next.set(listId, checked);
      return next;
    });
  }

  const diff = listChanges();
  const changeCount = diff.add.length + diff.remove.length;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (changeCount === 0 || total === 0) return;

    setPending(true);
    setError(null);

    try {
      const response = await fetch(
        audience === "leads" ? "/api/leads/bulk" : "/api/companies/bulk",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            action: "set_lists",
            ids: [...memberIds],
            add_list_ids: diff.add,
            remove_list_ids: diff.remove,
          }),
        },
      );

      if (!response.ok) {
        setError(await friendlyApiErrorResponse(response));
        return;
      }

      onOpenChange(false);
      onDone();
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Lists</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="max-h-64 space-y-3 overflow-y-auto rounded-md border border-border p-3">
            {groups.length === 0 ? (
              <p className="text-sm text-muted-foreground">No lists yet.</p>
            ) : (
              groups.map((group) => (
                <div key={group.key} className="space-y-1.5">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {group.label}
                  </p>
                  <ul className="space-y-1">
                    {group.lists.map((list) => (
                      <li key={list.id}>
                        <ListOption
                          name={list.name}
                          selected={stateFor(list.id)}
                          onToggle={() =>
                            toggleList(list.id, stateFor(list.id) !== true)
                          }
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>

          {error !== null ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="brand"
              disabled={pending || changeCount === 0}
            >
              {pending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
