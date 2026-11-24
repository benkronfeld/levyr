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
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import { listGroups } from "@/lib/lists/tree";
import type { AudienceList, ListTree } from "@/lib/lists/types";

const DUPLICATE_EMAIL = "A lead with this email already exists.";

interface AddToListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lookupId: string;
  tree: ListTree;
  onAdded: (lists: AudienceList[]) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Chooses one or more lead lists and adds a Finder lookup to each of them. */
export function AddToListDialog({
  open,
  onOpenChange,
  lookupId,
  tree,
  onAdded,
}: AddToListDialogProps) {
  const groups = listGroups(tree);
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleOpenChange(next: boolean) {
    if (!next) {
      setSelected(new Set());
      setError(null);
    }
    onOpenChange(next);
  }

  function toggleList(listId: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(listId)) {
        next.delete(listId);
      } else {
        next.add(listId);
      }
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected.size === 0) return;

    const chosen = groups
      .flatMap((group) => group.lists)
      .filter((list) => selected.has(list.id));
    if (chosen.length === 0) return;

    setPending(true);
    setError(null);

    try {
      const response = await fetch(`/api/finder/${lookupId}/add`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ list_ids: chosen.map((list) => list.id) }),
      });

      if (!response.ok) {
        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }
        setError(
          isRecord(payload) && payload.error === "duplicate_email"
            ? DUPLICATE_EMAIL
            : friendlyApiErrorPayload(payload),
        );
        return;
      }

      handleOpenChange(false);
      onAdded(chosen);
    } catch {
      setError(friendlyApiErrorPayload(null));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add to lists</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="max-h-64 space-y-3 overflow-y-auto rounded-md border border-gray-200 p-3">
            {groups.length === 0 ? (
              <p className="text-sm text-gray-600">Create a list first.</p>
            ) : (
              groups.map((group) => (
                <div key={group.key} className="space-y-1.5">
                  <p className="text-xs font-medium tracking-wide text-gray-500 uppercase">
                    {group.label}
                  </p>
                  <ul className="space-y-1">
                    {group.lists.map((list) => (
                      <li key={list.id}>
                        <ListOption
                          name={list.name}
                          selected={selected.has(list.id)}
                          onToggle={() => toggleList(list.id)}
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
              onClick={() => handleOpenChange(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="brand"
              disabled={pending || selected.size === 0}
            >
              {pending ? "Adding..." : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
