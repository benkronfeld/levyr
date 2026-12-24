"use client";

import {
  useEffect,
  useId,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  FolderIcon,
  FolderPlusIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  buildFolderPickerOptions,
  findFolderByExactName,
  mergePickerFolders,
  type FolderPickerOption,
} from "@/lib/lists/folder-picker";
import { listCreateSchema, listUpdateSchema } from "@/lib/lists/schema";
import type { Folder, ListType } from "@/lib/lists/types";
import { cn } from "@/lib/utils";

type ListDialogMode = "create" | "rename";

interface ListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: ListDialogMode;
  type: ListType;
  folders: Folder[];
  initialName?: string;
  initialFolderId?: string | null;
  pending?: boolean;
  error?: string | null;
  /** Creates a folder from inside the dialog and resolves it for selection. */
  onCreateFolder: (name: string) => Promise<Folder>;
  onSubmit: (values: { name: string; folder_id: string | null }) => void;
}

interface ListDialogFormProps {
  mode: ListDialogMode;
  type: ListType;
  folders: Folder[];
  initialName: string;
  initialFolderId: string | null;
  pending: boolean;
  error: string | null;
  onCreateFolder: (name: string) => Promise<Folder>;
  onSubmit: (values: { name: string; folder_id: string | null }) => void;
  onCancel: () => void;
}

interface FolderPickerProps {
  id: string;
  folders: Folder[];
  value: string | null;
  onChange: (folderId: string | null) => void;
  onCreateFolder: (name: string) => Promise<Folder>;
}

function optionKey(option: FolderPickerOption): string {
  if (option.kind === "none") return "none";
  if (option.kind === "folder") return option.folder.id;
  return `create:${option.name.toLowerCase()}`;
}

function optionLabel(option: FolderPickerOption): string {
  if (option.kind === "none") return "No folder";
  if (option.kind === "create") return `Create folder "${option.name}"`;
  return option.folder.name;
}

function optionIcon(option: FolderPickerOption) {
  if (option.kind === "create") {
    return <FolderPlusIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />;
  }
  return <FolderIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />;
}

/**
 * Searchable folder field with an inline "create folder" row. Folders created
 * here are added to the local list and selected immediately; the parent also
 * refreshes the sidebar so the folder appears there.
 */
function FolderPicker({
  id,
  folders,
  value,
  onChange,
  onCreateFolder,
}: FolderPickerProps) {
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [createdFolders, setCreatedFolders] = useState<Folder[]>([]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const allFolders = mergePickerFolders(folders, createdFolders);
  const options = buildFolderPickerOptions(allFolders, query);
  const selected = allFolders.find((folder) => folder.id === value) ?? null;
  const safeIndex = Math.min(activeIndex, options.length - 1);
  const activeOption: FolderPickerOption | undefined = options[safeIndex];

  function optionId(index: number): string {
    return `${listboxId}-option-${index}`;
  }

  // Keep the keyboard-active row visible while arrowing through a long list.
  useEffect(() => {
    if (!open) return;
    document
      .getElementById(`${listboxId}-option-${safeIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, safeIndex, listboxId]);

  function resetPicker() {
    setQuery("");
    setActiveIndex(0);
    setCreating(false);
    setCreateError(null);
  }

  function closePicker() {
    setOpen(false);
    resetPicker();
  }

  async function createFolder(name: string) {
    const existing = findFolderByExactName(allFolders, name);
    if (existing) {
      onChange(existing.id);
      closePicker();
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const folder = await onCreateFolder(name);
      setCreatedFolders((current) => [...current, folder]);
      onChange(folder.id);
      closePicker();
    } catch (error) {
      setCreateError(
        error instanceof Error && error.message.length > 0
          ? error.message
          : "The folder could not be created. Try again.",
      );
      setCreating(false);
    }
  }

  function choose(option: FolderPickerOption) {
    if (option.kind === "create") {
      void createFolder(option.name);
      return;
    }
    onChange(option.kind === "folder" ? option.folder.id : null);
    closePicker();
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, options.length - 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
      return;
    }
    if (event.key === "Enter" && activeOption) {
      event.preventDefault();
      choose(activeOption);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) resetPicker();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-haspopup="listbox"
          className="w-full justify-between font-normal"
        >
          <span className="flex min-w-0 items-center gap-2">
            <FolderIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span
              className={cn(
                "truncate",
                selected === null && "text-muted-foreground",
              )}
            >
              {selected?.name ?? "No folder"}
            </span>
          </span>
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4 shrink-0 opacity-50"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) p-0"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const content = event.currentTarget as HTMLElement | null;
          content?.querySelector<HTMLInputElement>("input")?.focus();
        }}
      >
        <div className="border-b border-border p-2">
          <Input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search folders"
            autoFocus
            aria-label="Search folders"
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeOption ? optionId(safeIndex) : undefined
            }
            disabled={creating}
            className="h-8"
          />
        </div>
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Folders"
          className="max-h-56 overflow-y-auto p-1"
        >
          {options.map((option, index) => {
            const isActive = index === safeIndex;
            const isSelected =
              option.kind === "none"
                ? value === null
                : option.kind === "folder" && option.folder.id === value;

            return (
              <li
                key={optionKey(option)}
                id={optionId(index)}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                  isActive
                    ? "bg-accent text-accent-foreground"
                    : "text-foreground",
                )}
              >
                {optionIcon(option)}
                <span className="truncate">{optionLabel(option)}</span>
                {isSelected ? (
                  <CheckIcon
                    aria-hidden="true"
                    className="ml-auto size-4 shrink-0"
                  />
                ) : null}
              </li>
            );
          })}
          {creating ? (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">
              Creating folder...
            </li>
          ) : null}
        </ul>
        {query.trim() === "" ? (
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
            {allFolders.length === 0
              ? "No folders yet. Type a name to create one."
              : "Type a name to create a new folder."}
          </p>
        ) : null}
        {createError ? (
          <p
            role="alert"
            className="border-t border-border px-3 py-2 text-xs text-destructive"
          >
            {createError}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function ListDialogForm({
  mode,
  type,
  folders,
  initialName,
  initialFolderId,
  pending,
  error,
  onCreateFolder,
  onSubmit,
  onCancel,
}: ListDialogFormProps) {
  const nameId = useId();
  const folderFieldId = useId();
  const [name, setName] = useState(initialName);
  const [folder, setFolder] = useState<string | null>(initialFolderId);
  const [fieldError, setFieldError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const parsed =
      mode === "create"
        ? listCreateSchema.safeParse({ name, type, folder_id: folder })
        : listUpdateSchema.safeParse({ name, folder_id: folder });

    if (!parsed.success) {
      const errors = parsed.error.flatten().fieldErrors;
      setFieldError(
        errors.name?.[0] ?? errors.folder_id?.[0] ?? "Check the list details.",
      );
      return;
    }

    setFieldError(null);
    onSubmit({
      name: parsed.data.name ?? name.trim(),
      folder_id: parsed.data.folder_id ?? null,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={nameId}>Name</Label>
        <Input
          id={nameId}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
          autoFocus
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={folderFieldId}>Folder</Label>
        <FolderPicker
          id={folderFieldId}
          folders={folders}
          value={folder}
          onChange={setFolder}
          onCreateFolder={onCreateFolder}
        />
      </div>
      {error ?? fieldError ? (
        <p role="alert" className="text-sm text-destructive">
          {error ?? fieldError}
        </p>
      ) : null}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant={mode === "create" ? "brand" : "default"}
          disabled={pending || name.trim().length === 0}
        >
          {pending ? "Saving..." : mode === "create" ? "Create list" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ListDialog({
  open,
  onOpenChange,
  mode,
  type,
  folders,
  initialName = "",
  initialFolderId = null,
  pending = false,
  error = null,
  onCreateFolder,
  onSubmit,
}: ListDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "New list" : "Rename list"}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Add a list. Search for a folder, create one here, or leave it unfiled."
              : "Change the name, or move the list to another or a new folder."}
          </DialogDescription>
        </DialogHeader>
        <ListDialogForm
          mode={mode}
          type={type}
          folders={folders}
          initialName={initialName}
          initialFolderId={initialFolderId}
          pending={pending}
          error={error}
          onCreateFolder={onCreateFolder}
          onSubmit={onSubmit}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
