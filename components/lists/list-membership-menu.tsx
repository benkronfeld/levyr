"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { XIcon } from "lucide-react";

import { ListOption } from "@/components/lists/list-option";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { listGroups } from "@/lib/lists/tree";
import type { ListTree } from "@/lib/lists/types";

interface ListMembershipMenuProps {
  /** The control that opens the menu. */
  trigger: ReactNode;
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

/**
 * A drop-down for every list membership edit. A list the whole selection is in
 * reads white, one only some are in reads between white and grey. Saving
 * applies the rows the user changed, adding and removing in one request.
 */
export function ListMembershipMenu({
  trigger,
  open,
  onOpenChange,
  ...form
}: ListMembershipMenuProps) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      {/* Mounted only while open, so each opening starts from what is saved. */}
      <PopoverContent align="start" className="w-48 rounded-none p-3">
        <MembershipForm {...form} onClose={() => onOpenChange(false)} />
      </PopoverContent>
    </Popover>
  );
}

function MembershipForm({
  tree,
  memberIds,
  memberCounts,
  audience,
  onDone,
  onClose,
}: Omit<ListMembershipMenuProps, "trigger" | "open" | "onOpenChange"> & {
  onClose: () => void;
}) {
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

  const add: string[] = [];
  const remove: string[] = [];
  for (const [listId, checked] of changes) {
    const count = memberCounts.get(listId) ?? 0;
    if (checked) {
      if (count < total) add.push(listId);
    } else if (count > 0) {
      remove.push(listId);
    }
  }
  const changeCount = add.length + remove.length;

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
            add_list_ids: add,
            remove_list_ids: remove,
          }),
        },
      );

      if (!response.ok) {
        setError(await friendlyApiErrorResponse(response));
        return;
      }

      onClose();
      onDone();
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate>
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Lists</p>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="cursor-pointer text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground"
        >
          <XIcon aria-hidden="true" className="size-4" />
        </button>
      </div>

      <div className="max-h-64 space-y-3 overflow-y-auto">
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">No lists yet.</p>
        ) : (
          groups.map((group) => (
            <div key={group.key}>
              <p className="pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {group.label}
              </p>
              <ul>
                {group.lists.map((list) => (
                  <li key={list.id}>
                    <ListOption
                      name={list.name}
                      selected={stateFor(list.id)}
                      onToggle={() =>
                        setChanges((current) =>
                          new Map(current).set(
                            list.id,
                            stateFor(list.id) !== true,
                          ),
                        )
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

      <Button
        type="submit"
        variant="brand"
        size="sm"
        className="w-full"
        disabled={pending || changeCount === 0}
      >
        {pending ? "Saving..." : "Save"}
      </Button>
    </form>
  );
}
