"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon, SearchIcon } from "lucide-react";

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { tagCreateSchema } from "@/lib/companies/schema";
import { diffTags, tagNameKey } from "@/lib/companies/tags";
import type { CompanyRow, Tag } from "@/lib/companies/types";

interface CompanyTagsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  company: CompanyRow | null;
  allTags: Tag[];
  onSaved: () => void;
}

const ERROR_MESSAGES: Record<string, string> = {
  company_not_found: "This company no longer exists.",
  tag_not_found: "That tag no longer exists.",
  invalid_request: "Check the form and try again.",
  internal_error: "Something went wrong. Try again.",
};

function friendlyMessage(code: string): string {
  return ERROR_MESSAGES[code] ?? "Something went wrong. Try again.";
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const payload: unknown = await response.json();
    if (payload !== null && typeof payload === "object" && "error" in payload) {
      const code = (payload as { error?: unknown }).error;
      if (typeof code === "string") return friendlyMessage(code);
    }
  } catch {
    // Non-JSON error body: keep the generic message.
  }
  return "Something went wrong. Try again.";
}

function compareTags(a: Tag, b: Tag): number {
  const left = a.name.toLowerCase();
  const right = b.name.toLowerCase();
  if (left < right) return -1;
  if (left > right) return 1;
  if (a.name < b.name) return -1;
  if (a.name > b.name) return 1;
  return 0;
}

interface CompanyTagsFormProps {
  company: CompanyRow;
  allTags: Tag[];
  onSaved: () => void;
  onCancel: () => void;
}

function CompanyTagsForm({
  company,
  allTags,
  onSaved,
  onCancel,
}: CompanyTagsFormProps) {
  const router = useRouter();
  const searchId = useId();
  const newTagId = useId();

  // Tags created in this dialog live here until the page refresh brings them
  // back through `allTags`; merging keeps both sources in one list.
  const [extraTags, setExtraTags] = useState<Tag[]>([]);
  const [selected, setSelected] = useState<string[]>(
    company.tags.map((tag) => tag.id),
  );
  const [filter, setFilter] = useState("");
  const [newTag, setNewTag] = useState("");
  const [createPending, setCreatePending] = useState(false);
  const [savePending, setSavePending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tags = useMemo(() => {
    const byId = new Map<string, Tag>();
    for (const tag of allTags) byId.set(tag.id, tag);
    for (const tag of extraTags) {
      if (!byId.has(tag.id)) byId.set(tag.id, tag);
    }
    return [...byId.values()].sort(compareTags);
  }, [allTags, extraTags]);

  const visibleTags = useMemo(() => {
    const needle = tagNameKey(filter);
    if (needle === "") return tags;
    return tags.filter((tag) => tagNameKey(tag.name).includes(needle));
  }, [tags, filter]);

  function toggle(tagId: string, checked: boolean) {
    setSelected((current) => {
      if (checked) {
        return current.includes(tagId) ? current : [...current, tagId];
      }
      return current.filter((id) => id !== tagId);
    });
  }

  async function handleCreateTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = tagCreateSchema.safeParse({ name: newTag });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid tag name.");
      return;
    }

    setCreatePending(true);
    try {
      const response = await fetch("/api/tags", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(parsed.data),
      });

      if (!response.ok) {
        setError(await readErrorMessage(response));
        return;
      }

      const payload = (await response.json()) as { tag?: Tag };
      const tag = payload.tag;
      if (tag === undefined) {
        setError("The tag could not be created. Try again.");
        return;
      }

      setExtraTags((current) =>
        current.some((existing) => existing.id === tag.id)
          ? current
          : [...current, tag],
      );
      setSelected((current) =>
        current.includes(tag.id) ? current : [...current, tag.id],
      );
      setNewTag("");
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setCreatePending(false);
    }
  }

  async function handleSave() {
    setError(null);

    const change = diffTags(
      company.tags.map((tag) => tag.id),
      selected,
    );
    const total = change.add.length + change.remove.length;
    if (total === 0) {
      onSaved();
      return;
    }

    setSavePending(true);
    let completed = 0;

    try {
      // Additions first, then removals, so a partial failure never drops a tag
      // before its replacement has been saved.
      for (const tagId of change.add) {
        const response = await fetch(`/api/companies/${company.id}/tags`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ tag_id: tagId }),
        });
        if (!response.ok) throw new Error(await readErrorMessage(response));
        completed += 1;
      }

      for (const tagId of change.remove) {
        const response = await fetch(
          `/api/companies/${company.id}/tags?tag_id=${encodeURIComponent(tagId)}`,
          {
            method: "DELETE",
            headers: { Accept: "application/json" },
          },
        );
        if (!response.ok) throw new Error(await readErrorMessage(response));
        completed += 1;
      }

      onSaved();
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : "Something went wrong. Try again.";
      const partial = completed > 0 && completed < total;
      setError(
        partial
          ? `${message} Some changes were saved; close and reopen to see the current tags.`
          : message,
      );
      if (partial) router.refresh();
    } finally {
      setSavePending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={searchId}>Search tags</Label>
        <div className="relative">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-gray-500"
          />
          <Input
            id={searchId}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Search tags"
            autoComplete="off"
            spellCheck={false}
            className="pl-8"
          />
        </div>
      </div>

      <div className="max-h-56 overflow-y-auto rounded-md border border-gray-200 p-2">
        {visibleTags.length === 0 ? (
          <p className="px-1 py-2 text-sm text-gray-600">
            {tags.length === 0
              ? "No tags yet. Create one below."
              : "No tags match your search."}
          </p>
        ) : (
          <ul className="space-y-1">
            {visibleTags.map((tag) => {
              const checkboxId = `company-tag-${tag.id}`;
              return (
                <li key={tag.id}>
                  <div className="flex items-center gap-2 rounded px-1 py-1 hover:bg-gray-50">
                    <Checkbox
                      id={checkboxId}
                      checked={selected.includes(tag.id)}
                      onCheckedChange={(checked) =>
                        toggle(tag.id, checked === true)
                      }
                    />
                    <Label
                      htmlFor={checkboxId}
                      className="cursor-pointer font-normal"
                    >
                      {tag.name}
                    </Label>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <form onSubmit={handleCreateTag} className="flex items-end gap-2">
        <div className="flex-1 space-y-1.5">
          <Label htmlFor={newTagId}>Create tag</Label>
          <Input
            id={newTagId}
            value={newTag}
            onChange={(event) => setNewTag(event.target.value)}
            placeholder="New tag name"
            maxLength={50}
            autoComplete="off"
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={createPending || newTag.trim().length === 0}
        >
          <PlusIcon aria-hidden="true" />
          {createPending ? "Creating..." : "Create tag"}
        </Button>
      </form>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={savePending}
        >
          Cancel
        </Button>
        <Button
          type="button"
          onClick={() => {
            void handleSave();
          }}
          disabled={savePending || createPending}
        >
          {savePending ? "Saving..." : "Save tags"}
        </Button>
      </DialogFooter>
    </div>
  );
}

export function CompanyTagsDialog({
  open,
  onOpenChange,
  company,
  allTags,
  onSaved,
}: CompanyTagsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tags</DialogTitle>
          <DialogDescription>
            {company === null
              ? "Choose the tags for this company."
              : `Choose the tags for ${company.name}.`}
          </DialogDescription>
        </DialogHeader>
        {company === null ? null : (
          <CompanyTagsForm
            key={company.id}
            company={company}
            allTags={allTags}
            onSaved={onSaved}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
