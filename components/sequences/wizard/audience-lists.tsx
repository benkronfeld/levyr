"use client";

import { useState } from "react";
import { FolderIcon, ListIcon } from "lucide-react";

import type { AudienceList, ListTree } from "@/lib/lists/types";
import { cn } from "@/lib/utils";

const ROW =
  "flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * The Network page's folders and lists, laid out the same way but in black and
 * white, for picking one. Nothing here can be added, renamed or deleted.
 */
export function AudienceLists({
  tree,
  selectedListId,
  onSelect,
}: {
  tree: ListTree;
  selectedListId: string | null;
  onSelect: (listId: string) => void;
}) {
  // As on the Network page, one folder is open: at first the one in use.
  const holding =
    tree.folders.find((group) =>
      group.lists.some((list) => list.id === selectedListId),
    )?.folder.id ?? null;
  const [openFolderId, setOpenFolderId] = useState(holding);
  const [seen, setSeen] = useState(selectedListId);
  if (seen !== selectedListId) {
    setSeen(selectedListId);
    setOpenFolderId(holding);
  }

  function row(list: AudienceList) {
    const selected = list.id === selectedListId;
    return (
      <li key={list.id}>
        <button
          type="button"
          aria-current={selected || undefined}
          onClick={() => onSelect(list.id)}
          className={cn(
            ROW,
            "gap-2",
            selected
              ? "font-medium text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <ListIcon aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{list.name}</span>
          <span className="ml-auto shrink-0 pl-1 text-xs text-muted-foreground tabular-nums">
            {list.member_count ?? 0}
          </span>
        </button>
      </li>
    );
  }

  return (
    <nav aria-label="Lists" className="space-y-3">
      <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Lists
      </h2>
      <div className="-mx-2 space-y-1">
        {tree.folders.map((group) => {
          const collapsed = openFolderId !== group.folder.id;
          return (
            <div key={group.folder.id} className="space-y-1">
              <button
                type="button"
                aria-expanded={!collapsed}
                onClick={() =>
                  setOpenFolderId(collapsed ? group.folder.id : null)
                }
                className={cn(
                  ROW,
                  "gap-1.5 font-medium text-muted-foreground hover:text-foreground",
                )}
              >
                <FolderIcon
                  aria-hidden="true"
                  className={cn("size-4 shrink-0", collapsed && "fill-current")}
                />
                <span className="truncate">{group.folder.name}</span>
              </button>
              {collapsed ? null : (
                <ul className="space-y-0.5 pl-2">
                  {group.lists.length > 0 ? (
                    group.lists.map(row)
                  ) : (
                    <li className="px-2 py-1 text-sm text-muted-foreground">
                      No lists
                    </li>
                  )}
                </ul>
              )}
            </div>
          );
        })}

        {tree.unfiled.length > 0 ? (
          <div className="space-y-1 pt-1">
            <p className="px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Unfiled
            </p>
            <ul className="space-y-0.5">{tree.unfiled.map(row)}</ul>
          </div>
        ) : null}
      </div>
    </nav>
  );
}
