"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FolderIcon,
  FolderPlusIcon,
  ListIcon,
  MoreHorizontalIcon,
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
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

  function renderListRow(list: AudienceList) {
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
            <ListIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{list.name}</span>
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
            className="text-gray-600 hover:text-black"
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
            className="text-gray-600 hover:text-black"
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
          return (
            <div key={group.folder.id} className="space-y-1">
              <div className="flex items-center gap-0.5 rounded-md hover:bg-gray-50">
                <button
                  type="button"
                  onClick={() => toggleFolder(group.folder.id)}
                  aria-expanded={!collapsed}
                  className={cn(
                    "flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm font-medium text-gray-700 hover:text-black",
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
                    className="size-4 shrink-0 text-gray-500"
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

              {collapsed ? null : (
                <ul className="space-y-0.5 pl-4">
                  {group.lists.length > 0 ? (
                    group.lists.map(renderListRow)
                  ) : (
                    <li className="px-2 py-1 text-sm text-gray-500">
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
            <p className="px-2 text-xs font-medium uppercase tracking-wide text-gray-500">
              Unfiled
            </p>
            <ul className="space-y-0.5">{tree.unfiled.map(renderListRow)}</ul>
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
