"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CircleDashedIcon,
  FolderIcon,
  FolderPlusIcon,
  ListIcon,
  MoreHorizontalIcon,
  PaletteIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { FolderDialog } from "@/components/lists/folder-dialog";
import { ListDialog } from "@/components/lists/list-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import {
  FOLDER_COLORS,
  folderColor,
  isFolderColorName,
} from "@/lib/lists/folder-color";
import type { FolderColor, FolderColorName } from "@/lib/lists/folder-color";
import type {
  AudienceList,
  Folder,
  ListTree,
  ListType,
} from "@/lib/lists/types";
import { cn } from "@/lib/utils";

interface ListPanelProps {
  type: ListType;
  basePath: string;
  tree: ListTree;
  selectedListId: string | null;
}

type FolderDialogState =
  | { mode: "create" }
  | { mode: "rename"; folder: Folder };

type ListDialogState =
  | { mode: "create"; folderId: string | null }
  | { mode: "rename"; list: AudienceList };

type DeleteTarget =
  | { kind: "folder"; folder: Folder }
  | { kind: "list"; list: AudienceList };

async function apiRequest<T>(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<T | null> {
  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(await friendlyApiErrorResponse(response));
  }

  if (response.status === 204) return null;
  return (await response.json()) as T;
}

function messageFrom(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : "Something went wrong. Try again.";
}

const LINK_FOCUS =
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

export function ListPanel({
  type,
  basePath,
  tree,
  selectedListId,
}: ListPanelProps) {
  const router = useRouter();
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<string[]>([]);
  const [folderDialog, setFolderDialog] = useState<FolderDialogState | null>(
    null,
  );
  const [listDialog, setListDialog] = useState<ListDialogState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [dialogPending, setDialogPending] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [colorPendingFolderId, setColorPendingFolderId] = useState<
    string | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  // The tree is already scoped by type; filter defensively so the picker can
  // never offer a folder that belongs to the other audience type.
  const folderOptions = tree.folders
    .map((group) => group.folder)
    .filter((folder) => folder.type === type);
  const hasAnyList =
    tree.unfiled.length > 0 ||
    tree.folders.some((group) => group.lists.length > 0);

  function toggleFolder(folderId: string) {
    setCollapsedFolderIds((current) =>
      current.includes(folderId)
        ? current.filter((id) => id !== folderId)
        : [...current, folderId],
    );
  }

  function openNewFolder() {
    setDialogError(null);
    setFolderDialog({ mode: "create" });
  }

  function openRenameFolder(folder: Folder) {
    setDialogError(null);
    setFolderDialog({ mode: "rename", folder });
  }

  /**
   * Persists a folder color from the actions submenu. "auto" sends null, which
   * clears the stored color and falls back to the deterministic id hash. The
   * tree re-reads the stored value after `router.refresh()`.
   */
  async function updateFolderColor(folder: Folder, value: string) {
    if ((folder.color ?? "auto") === value) return;
    if (colorPendingFolderId === folder.id) return;

    let color: FolderColorName | null;
    if (value === "auto") {
      color = null;
    } else if (isFolderColorName(value)) {
      color = value;
    } else {
      return;
    }

    setColorPendingFolderId(folder.id);
    setError(null);
    try {
      const result = await apiRequest<{ folder: Folder }>(
        `/api/folders/${folder.id}`,
        "PATCH",
        { color },
      );
      if (!result?.folder) {
        throw new Error("The folder color could not be saved. Try again.");
      }
      router.refresh();
    } catch (mutationError) {
      setError(messageFrom(mutationError));
    } finally {
      setColorPendingFolderId(null);
    }
  }

  function openNewList() {
    setDialogError(null);
    setListDialog({ mode: "create", folderId: null });
  }

  function openRenameList(list: AudienceList) {
    setDialogError(null);
    setListDialog({ mode: "rename", list });
  }

  /**
   * Creates a folder from inside the list dialog. The picker selects the
   * returned folder itself; refreshing the tree makes it appear in the sidebar
   * without closing the open dialog.
   */
  async function createFolderFromList(name: string): Promise<Folder> {
    const result = await apiRequest<{ folder: Folder }>("/api/folders", "POST", {
      name,
      type,
    });
    const created = result?.folder;
    if (!created) {
      throw new Error("The folder could not be created. Try again.");
    }
    router.refresh();
    return created;
  }

  async function submitFolder(values: { name: string }) {
    if (!folderDialog) return;
    setDialogPending(true);
    setDialogError(null);
    try {
      const result =
        folderDialog.mode === "create"
          ? await apiRequest<{ folder: Folder }>("/api/folders", "POST", {
              name: values.name,
              type,
            })
          : await apiRequest<{ folder: Folder }>(
              `/api/folders/${folderDialog.folder.id}`,
              "PATCH",
              { name: values.name },
            );

      if (!result?.folder) {
        throw new Error("The folder could not be saved. Try again.");
      }
      setFolderDialog(null);
      router.refresh();
    } catch (mutationError) {
      setDialogError(messageFrom(mutationError));
    } finally {
      setDialogPending(false);
    }
  }

  async function submitList(values: {
    name: string;
    folder_id: string | null;
  }) {
    if (!listDialog) return;
    setDialogPending(true);
    setDialogError(null);
    try {
      if (listDialog.mode === "create") {
        const result = await apiRequest<{ list: AudienceList }>(
          "/api/lists",
          "POST",
          { name: values.name, type, folder_id: values.folder_id },
        );
        const created = result?.list;
        if (!created) {
          throw new Error("The list could not be created. Try again.");
        }
        setListDialog(null);
        router.push(`${basePath}?list_id=${created.id}`);
        router.refresh();
      } else {
        const result = await apiRequest<{ list: AudienceList }>(
          `/api/lists/${listDialog.list.id}`,
          "PATCH",
          { name: values.name, folder_id: values.folder_id },
        );
        if (!result?.list) {
          throw new Error("The list could not be saved. Try again.");
        }
        setListDialog(null);
        router.refresh();
      }
    } catch (mutationError) {
      setDialogError(messageFrom(mutationError));
    } finally {
      setDialogPending(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeletePending(true);
    setError(null);
    try {
      if (deleteTarget.kind === "folder") {
        await apiRequest<null>(
          `/api/folders/${deleteTarget.folder.id}`,
          "DELETE",
        );
      } else {
        await apiRequest<null>(`/api/lists/${deleteTarget.list.id}`, "DELETE");
      }

      const removedSelectedList =
        deleteTarget.kind === "list" &&
        deleteTarget.list.id === selectedListId;
      setDeleteTarget(null);
      if (removedSelectedList) router.replace(basePath);
      router.refresh();
    } catch (mutationError) {
      setError(messageFrom(mutationError));
      setDeleteTarget(null);
    } finally {
      setDeletePending(false);
    }
  }

  function renderListRow(list: AudienceList, color?: FolderColor) {
    const selected = list.id === selectedListId;
    return (
      <li key={list.id}>
        <div
          className={cn(
            "flex items-center gap-0.5 rounded-md",
            selected ? "bg-gray-100" : "hover:bg-gray-50",
          )}
        >
          <Link
            href={`${basePath}?list_id=${list.id}`}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-sm",
              LINK_FOCUS,
              selected
                ? "bg-gray-100 font-medium text-black"
                : "text-gray-600 hover:text-black",
            )}
          >
            <ListIcon
              aria-hidden="true"
              className={cn("size-4 shrink-0", color?.nestedIcon)}
            />
            <span className="truncate">{list.name}</span>
            <span className="ml-auto shrink-0 pl-1 text-xs tabular-nums text-gray-500">
              {list.member_count ?? 0}
            </span>
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Actions for list ${list.name}`}
                className="shrink-0 text-gray-500 hover:text-black"
              >
                <MoreHorizontalIcon aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => openRenameList(list)}>
                <PencilIcon aria-hidden="true" />
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setDeleteTarget({ kind: "list", list })}
              >
                <Trash2Icon aria-hidden="true" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </li>
    );
  }

  const folderDialogName =
    folderDialog && folderDialog.mode === "rename"
      ? folderDialog.folder.name
      : "";

  return (
    <nav
      aria-label="Lists"
      className="space-y-3 md:border-t md:border-gray-200 md:pt-4"
    >
      <div className="flex items-center justify-between gap-1">
        <h2 className="text-xs font-medium uppercase tracking-wide text-gray-500">
          Lists
        </h2>
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="New folder"
            title="New folder"
            onClick={openNewFolder}
            className="text-brand hover:text-brand-hover"
          >
            <FolderPlusIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="New list"
            title="New list"
            onClick={openNewList}
            className="text-brand hover:text-brand-hover"
          >
            <PlusIcon aria-hidden="true" />
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {!hasAnyList ? (
        <div className="rounded-md border border-dashed border-gray-200 px-3 py-4 text-center">
          <p className="text-sm font-medium text-black">No lists yet</p>
          <p className="mt-1 text-xs text-gray-500">
            Create a folder or a list with the buttons above.
          </p>
        </div>
      ) : null}

      <div className="space-y-1">
        {tree.folders.map((group) => {
          const collapsed = collapsedFolderIds.includes(group.folder.id);
          const color = folderColor(group.folder.id, group.folder.color);
          return (
            <div key={group.folder.id} className="space-y-1">
              <div className="flex items-center gap-0.5 rounded-md hover:bg-gray-50">
                <button
                  type="button"
                  onClick={() => toggleFolder(group.folder.id)}
                  aria-expanded={!collapsed}
                  className={cn(
                    // Compact left inset: the section column is narrow, so the
                    // tree sits closer to the edge and names keep more room.
                    "flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 py-1.5 text-left text-sm font-medium text-gray-700 hover:text-black",
                    LINK_FOCUS,
                  )}
                >
                  {collapsed ? (
                    <ChevronRightIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-gray-400"
                    />
                  ) : (
                    <ChevronDownIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-gray-400"
                    />
                  )}
                  <FolderIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0",
                      color.icon,
                      collapsed && "fill-current",
                    )}
                  />
                  <span className="truncate">{group.folder.name}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Actions for folder ${group.folder.name}`}
                      className="shrink-0 text-gray-500 hover:text-black"
                    >
                      <MoreHorizontalIcon aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() => openRenameFolder(group.folder)}
                    >
                      <PencilIcon aria-hidden="true" />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <PaletteIcon aria-hidden="true" />
                        Color
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        <DropdownMenuRadioGroup
                          value={group.folder.color ?? "auto"}
                          onValueChange={(value) =>
                            void updateFolderColor(group.folder, value)
                          }
                        >
                          <DropdownMenuRadioItem
                            value="auto"
                            disabled={colorPendingFolderId === group.folder.id}
                          >
                            <CircleDashedIcon
                              aria-hidden="true"
                              className="text-gray-400"
                            />
                            <span>Automatic</span>
                          </DropdownMenuRadioItem>
                          {FOLDER_COLORS.map((entry) => (
                            <DropdownMenuRadioItem
                              key={entry.name}
                              value={entry.name}
                              disabled={
                                colorPendingFolderId === group.folder.id
                              }
                            >
                              <span
                                aria-hidden="true"
                                className={cn("size-2 rounded-full", entry.dot)}
                              />
                              <span className="capitalize">{entry.name}</span>
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() =>
                        setDeleteTarget({ kind: "folder", folder: group.folder })
                      }
                    >
                      <Trash2Icon aria-hidden="true" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <div
                className={cn(
                  "grid transition-[grid-template-rows] duration-150 ease-out motion-reduce:transition-none",
                  collapsed ? "grid-rows-[0fr]" : "grid-rows-[1fr]",
                )}
                inert={collapsed || undefined}
                aria-hidden={collapsed || undefined}
              >
                <ul className="min-h-0 overflow-hidden space-y-0.5 pl-2">
                  {group.lists.length > 0 ? (
                    group.lists.map((list) => renderListRow(list, color))
                  ) : (
                    <li className="px-2 py-1 text-sm text-gray-500">
                      No lists
                    </li>
                  )}
                </ul>
              </div>
            </div>
          );
        })}

        {tree.unfiled.length > 0 ? (
          <div className="space-y-1 pt-1">
            <p className="px-2 text-xs font-medium uppercase tracking-wide text-gray-500">
              Unfiled
            </p>
            <ul className="space-y-0.5">
              {tree.unfiled.map((list) => renderListRow(list))}
            </ul>
          </div>
        ) : null}
      </div>

      <FolderDialog
        open={folderDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            setFolderDialog(null);
            setDialogError(null);
          }
        }}
        mode={folderDialog?.mode ?? "create"}
        type={type}
        initialName={folderDialogName}
        pending={dialogPending}
        error={dialogError}
        onSubmit={submitFolder}
      />

      <ListDialog
        open={listDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            setListDialog(null);
            setDialogError(null);
          }
        }}
        mode={listDialog?.mode ?? "create"}
        type={type}
        folders={folderOptions}
        initialName={
          listDialog && listDialog.mode === "rename"
            ? listDialog.list.name
            : ""
        }
        initialFolderId={
          listDialog && listDialog.mode === "rename"
            ? listDialog.list.folder_id
            : null
        }
        pending={dialogPending}
        error={dialogError}
        onCreateFolder={createFolderFromList}
        onSubmit={submitList}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={
          deleteTarget
            ? deleteTarget.kind === "folder"
              ? `Delete folder "${deleteTarget.folder.name}"?`
              : `Delete list "${deleteTarget.list.name}"?`
            : "Delete"
        }
        description={
          deleteTarget
            ? deleteTarget.kind === "folder"
              ? "Lists in this folder become unfiled. Leads/companies are kept."
              : "Leads/companies are kept. Records that belong only to this list will no longer be reachable until they are added to another list."
            : ""
        }
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        pending={deletePending}
        destructive
      />
    </nav>
  );
}
