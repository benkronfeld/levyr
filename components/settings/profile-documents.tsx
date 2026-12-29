"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileTextIcon, Trash2Icon, UploadIcon } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Button } from "@/components/ui/button";
import { DOCUMENT_ACCEPT, documentUploadSchema } from "@/lib/account/schema";
import type { ProfileDocument } from "@/lib/account/types";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { uploadToTicket } from "@/lib/uploads/client";

const DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function postJson(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await friendlyApiErrorResponse(response));
  return response.json();
}

/** One drop box for resumes, cover letters and other files. */
export function ProfileDocuments({
  documents,
  filesDisabled = false,
}: {
  documents: ProfileDocument[];
  /** The public demo: sample rows only, so no uploading or opening. */
  filesDisabled?: boolean;
}) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<ProfileDocument | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function upload(file: File) {
    const parsed = documentUploadSchema.safeParse({
      file_name: file.name,
      size: file.size,
    });
    if (!parsed.success) {
      throw new Error(`${file.name}: ${parsed.error.issues[0].message}`);
    }
    const ticket = await postJson("/api/profile/documents/upload", parsed.data);
    await uploadToTicket(ticket, file);
    await postJson("/api/profile/documents", {
      file_name: parsed.data.file_name,
      path: ticket.path,
    });
  }

  /** One at a time; a failed file does not stop the rest. */
  async function uploadAll(files: File[]) {
    if (filesDisabled || uploading || files.length === 0) return;
    setUploading(true);
    setError(null);
    for (const file of files) {
      try {
        await upload(file);
      } catch (failure) {
        setError(
          failure instanceof Error && failure.message
            ? failure.message
            : "Upload failed. Try again.",
        );
      }
    }
    setUploading(false);
    router.refresh();
  }

  async function remove() {
    if (target === null) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/profile/documents/${target.id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });
      // A 404 means it is already gone.
      if (!response.ok && response.status !== 404) {
        setDeleteError(await friendlyApiErrorResponse(response));
        return;
      }
      setTarget(null);
      router.refresh();
    } catch {
      setDeleteError("Something went wrong. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  const off = filesDisabled || uploading;

  return (
    <section
      aria-labelledby="uploads-heading"
      className="flex flex-col gap-3"
    >
      <h2 id="uploads-heading" className="text-sm font-medium text-foreground">
        Uploads
      </h2>

      <label
        onDragOver={(event) => {
          // Always cancelled, so a dropped file never replaces the page.
          event.preventDefault();
          if (!off) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            setDragging(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void uploadAll([...event.dataTransfer.files]);
        }}
        className={`flex min-h-36 flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors focus-within:ring-2 focus-within:ring-brand/40 ${
          dragging ? "border-brand bg-secondary" : "border-border"
        } ${off ? "opacity-60" : "cursor-pointer hover:bg-card"}`}
      >
        <UploadIcon
          aria-hidden="true"
          className="size-7 text-muted-foreground"
        />
        <span className="text-sm text-foreground">
          {uploading
            ? "Uploading…"
            : "Drag and drop, or upload files from your computer"}
        </span>
        <span className="text-xs text-muted-foreground">
          Resumes, cover letters and more · PDF or Word, up to 10 MB
        </span>
        <input
          type="file"
          multiple
          accept={DOCUMENT_ACCEPT}
          disabled={off}
          className="sr-only"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            void uploadAll(files);
          }}
        />
      </label>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {documents.length === 0 ? null : (
        <ul className="divide-y divide-border">
          {documents.map((document) => (
            <li key={document.id} className="flex items-center gap-3 py-1.5 text-sm">
              <FileTextIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground"
              />
              {filesDisabled ? (
                <span className="truncate text-foreground">
                  {document.file_name}
                </span>
              ) : (
                <a
                  href={`/api/profile/documents/${document.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate text-foreground underline-offset-4 hover:underline"
                >
                  {document.file_name}
                </a>
              )}
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                {formatSize(document.size_bytes)}
                <span className="hidden sm:inline">
                  {" · "}
                  {DATE.format(new Date(document.created_at))}
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground hover:text-red-300"
                aria-label={`Delete ${document.file_name}`}
                onClick={() => {
                  setDeleteError(null);
                  setTarget(document);
                }}
              >
                <Trash2Icon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title={target ? `Delete ${target.file_name}?` : "Delete file?"}
        description={deleteError ?? "The file is removed for good."}
        confirmLabel="Delete"
        onConfirm={() => void remove()}
        pending={deleting}
        destructive
      />
    </section>
  );
}
