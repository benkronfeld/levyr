"use client";

import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { listGroups } from "@/lib/lists/tree";
import type { ListTree } from "@/lib/lists/types";

type MembershipMode = "add" | "remove";

interface ListMembershipDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: MembershipMode;
  tree: ListTree;
  currentListId: string | null;
  memberIds: readonly string[];
  /** Lists at least one selected record already belongs to. */
  memberListIds: ReadonlySet<string>;
  audience: "leads" | "companies";
  onDone: () => void;
}

const GENERIC_ERROR = "Something went wrong. Try again.";

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

/** Adds or removes the current selection to one or more lists in one request. */
export function ListMembershipDialog({
  open,
  onOpenChange,
  mode,
  tree,
  currentListId,
  memberIds,
  memberListIds,
  audience,
  onDone,
}: ListMembershipDialogProps) {
  const checkboxGroupId = useId();
  // The parent mounts this dialog per open, so the first choice is: none for
  // adding, the current list for removing (that is what the user was viewing).
  const [selectedListIds, setSelectedListIds] = useState<string[]>(() =>
    mode === "remove" && currentListId !== null ? [currentListId] : [],
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const groups = listGroups(tree)
    .map((group) => ({
      ...group,
      lists: group.lists.filter((list) =>
        mode === "add"
          ? list.id !== currentListId
          : memberListIds.has(list.id),
      ),
    }))
    .filter((group) => group.lists.length > 0);

  const count = memberIds.length;
  const recordLabel =
    audience === "leads"
      ? plural(count, "person", "people")
      : plural(count, "company", "companies");
  const title = mode === "add" ? "Add to lists" : "Remove from lists";
  const description =
    mode === "add"
      ? `${count} ${recordLabel} selected. Choose the lists to add them to.`
      : `${count} ${recordLabel} selected. Choose the lists to remove them from. They are not deleted.`;
  const emptyMessage =
    mode === "add"
      ? "There are no other lists to add them to."
      : "They are not in any other lists.";

  function toggleList(listId: string, checked: boolean) {
    setSelectedListIds((current) => {
      if (checked) {
        return current.includes(listId) ? current : [...current, listId];
      }
      return current.filter((id) => id !== listId);
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedListIds.length === 0 || count === 0) return;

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
            action: mode === "add" ? "add_lists" : "remove_lists",
            ids: [...memberIds],
            list_ids: selectedListIds,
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="max-h-64 space-y-3 overflow-y-auto rounded-md border border-gray-200 p-3">
            {groups.length === 0 ? (
              <p className="text-sm text-gray-600">{emptyMessage}</p>
            ) : (
              groups.map((group) => (
                <div key={group.key} className="space-y-1.5">
                  <p className="text-xs font-medium tracking-wide text-gray-500 uppercase">
                    {group.label}
                  </p>
                  <ul className="space-y-1.5">
                    {group.lists.map((list) => {
                      const checkboxId = `${checkboxGroupId}-${list.id}`;
                      return (
                        <li key={list.id}>
                          <div className="flex items-center gap-2">
                            <Checkbox
                              id={checkboxId}
                              checked={selectedListIds.includes(list.id)}
                              onCheckedChange={(checked) =>
                                toggleList(list.id, checked === true)
                              }
                            />
                            <Label
                              htmlFor={checkboxId}
                              className="text-sm font-normal text-gray-700"
                            >
                              {list.name}
                            </Label>
                          </div>
                        </li>
                      );
                    })}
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
              variant={mode === "add" ? "brand" : "default"}
              disabled={pending || selectedListIds.length === 0}
            >
              {pending
                ? "Saving..."
                : `${mode === "add" ? "Add to" : "Remove from"} ${
                    selectedListIds.length
                  } ${plural(selectedListIds.length, "list", "lists")}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
