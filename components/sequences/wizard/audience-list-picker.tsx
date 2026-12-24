"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckIcon, SearchIcon } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { listGroups } from "@/lib/lists/tree";
import type { AudienceList, ListTree } from "@/lib/lists/types";
import { cn } from "@/lib/utils";

interface AudienceListPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listTree: ListTree;
  activeListId: string | null;
  onChoose: (listId: string) => void;
}

function matchesQuery(list: AudienceList, query: string): boolean {
  if (query.trim() === "") return true;
  return list.name.toLowerCase().includes(query.trim().toLowerCase());
}

/** The popup that chooses which lead list the audience table shows. */
export function AudienceListPicker({
  open,
  onOpenChange,
  listTree,
  activeListId,
  onChoose,
}: AudienceListPickerProps) {
  const [query, setQuery] = useState("");

  const groups = useMemo(
    () =>
      listGroups(listTree)
        .map((group) => ({
          ...group,
          lists: group.lists.filter((list) => matchesQuery(list, query)),
        }))
        .filter((group) => group.lists.length > 0),
    [listTree, query],
  );

  const hasLists = useMemo(
    () => listGroups(listTree).some((group) => group.lists.length > 0),
    [listTree],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery("");
        onOpenChange(next);
      }}
    >
      <DialogContent aria-describedby={undefined} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Choose a lead list</DialogTitle>
        </DialogHeader>

        {hasLists ? (
          <>
            <div className="relative">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground/80"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search lists"
                aria-label="Search lists"
                className="pl-8"
                autoComplete="off"
              />
            </div>

            <div className="max-h-72 space-y-3 overflow-y-auto">
              {groups.length === 0 ? (
                <p className="text-sm text-muted-foreground">No lists match.</p>
              ) : (
                groups.map((group) => (
                  <div key={group.key}>
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {group.label}
                    </p>
                    <ul className="mt-1 space-y-0.5">
                      {group.lists.map((list) => {
                        const active = list.id === activeListId;
                        return (
                          <li key={list.id}>
                            <button
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                onChoose(list.id);
                                onOpenChange(false);
                              }}
                              className={cn(
                                "flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors",
                                active
                                  ? "bg-brand/10 text-foreground"
                                  : "text-foreground/90 hover:bg-accent",
                              )}
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-medium">
                                  {list.name}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {list.member_count ?? 0}{" "}
                                  {(list.member_count ?? 0) === 1
                                    ? "member"
                                    : "members"}
                                </span>
                              </span>
                              {active ? (
                                <CheckIcon
                                  aria-hidden="true"
                                  className="size-4 shrink-0 text-brand"
                                />
                              ) : null}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            No lead lists yet.{" "}
            <Link href="/leads" className="text-brand underline">
              Create a list from People
            </Link>{" "}
            first.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
