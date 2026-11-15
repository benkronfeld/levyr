"use client";

import { useId, useState, type FormEvent } from "react";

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
import { folderCreateSchema, folderUpdateSchema } from "@/lib/lists/schema";
import type { ListType } from "@/lib/lists/types";

type FolderDialogMode = "create" | "rename";

interface FolderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: FolderDialogMode;
  type: ListType;
  initialName?: string;
  pending?: boolean;
  error?: string | null;
  onSubmit: (values: { name: string }) => void;
}

interface FolderDialogFormProps {
  mode: FolderDialogMode;
  type: ListType;
  initialName: string;
  pending: boolean;
  error: string | null;
  onSubmit: (values: { name: string }) => void;
  onCancel: () => void;
}

function FolderDialogForm({
  mode,
  type,
  initialName,
  pending,
  error,
  onSubmit,
  onCancel,
}: FolderDialogFormProps) {
  const nameId = useId();
  const [name, setName] = useState(initialName);
  const [fieldError, setFieldError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const parsed =
      mode === "create"
        ? folderCreateSchema.safeParse({ name, type })
        : folderUpdateSchema.safeParse({ name });

    if (!parsed.success) {
      setFieldError(parsed.error.flatten().fieldErrors.name?.[0] ?? "Enter a name.");
      return;
    }

    setFieldError(null);
    // `name` is always supplied here; the update schema also allows a
    // color-only patch, so TypeScript sees it as optional.
    onSubmit({ name: parsed.data.name ?? name.trim() });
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
          {pending ? "Saving..." : mode === "create" ? "Create folder" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function FolderDialog({
  open,
  onOpenChange,
  mode,
  type,
  initialName = "",
  pending = false,
  error = null,
  onSubmit,
}: FolderDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "New folder" : "Rename folder"}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Create a folder to group lists in the sidebar."
              : "Change the folder name. Its lists stay in place."}
          </DialogDescription>
        </DialogHeader>
        <FolderDialogForm
          mode={mode}
          type={type}
          initialName={initialName}
          pending={pending}
          error={error}
          onSubmit={onSubmit}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
