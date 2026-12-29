import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import {
  isUploadMimeType,
  MAX_UPLOAD_BYTES,
  type UploadTicket,
} from "@/lib/uploads/schema";

/** A user-facing upload failure; the composer shows `message` verbatim. */
export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

export interface UploadedAttachment {
  url: string;
  fileName: string;
  isImage: boolean;
}

let browserClient: SupabaseClient | null = null;

/**
 * Stateless anon-key client for Storage only. The service-role key never
 * reaches the browser; the signed token authorizes exactly one object.
 */
function storageClient(): SupabaseClient {
  if (browserClient !== null) return browserClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url === undefined || url === "" || key === undefined || key === "") {
    throw new UploadError("Uploads are not configured.");
  }

  browserClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return browserClient;
}

/** Same limits the route enforces, checked before any request is made. */
export function validateUploadFile(file: File): string | null {
  if (!isUploadMimeType(file.type)) {
    return "Choose a PNG, JPEG, GIF, WebP, or PDF file.";
  }
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) {
    return "The file is too large. The limit is 10 MB.";
  }
  return null;
}

async function readUploadError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: string;
    message?: string;
    field_errors?: Record<string, string>;
  } | null;

  if (body?.error === "unauthorized") {
    return "Your session expired. Sign in again.";
  }

  if (body?.error === "demo_unavailable") {
    return friendlyApiErrorPayload(body);
  }

  const fieldMessage =
    body?.field_errors === undefined
      ? undefined
      : Object.values(body.field_errors)[0];

  return fieldMessage ?? body?.message ?? "Upload failed. Try again.";
}

/** Sends one file's bytes to the object a signed ticket names. */
export async function uploadToTicket(
  ticket: { bucket: string; path: string; token: string; content_type: string },
  file: File,
): Promise<void> {
  // Storage takes a file's type from the file itself, and some browsers give
  // Word documents none.
  const typed = new File([file], file.name, { type: ticket.content_type });
  const { error } = await storageClient()
    .storage.from(ticket.bucket)
    .uploadToSignedUrl(ticket.path, ticket.token, typed, {
      contentType: ticket.content_type,
    });

  if (error !== null) throw new UploadError("Upload failed. Try again.");
}

/**
 * Uploads one attachment: asks the owner-gated route for a signed URL, then
 * sends the bytes from the browser straight to Storage.
 */
export async function uploadAttachment(file: File): Promise<UploadedAttachment> {
  const validationError = validateUploadFile(file);
  if (validationError !== null) throw new UploadError(validationError);

  const response = await fetch("/api/uploads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      file_name: file.name,
      content_type: file.type,
      size: file.size,
    }),
  }).catch(() => null);

  if (response === null) {
    throw new UploadError(
      "Upload failed. Check your connection and try again.",
    );
  }
  if (!response.ok) throw new UploadError(await readUploadError(response));

  const ticket = (await response.json().catch(() => null)) as UploadTicket | null;
  if (ticket === null) throw new UploadError("Upload failed. Try again.");

  await uploadToTicket(ticket, file);

  return {
    url: ticket.public_url,
    fileName: ticket.file_name,
    isImage: ticket.kind === "image",
  };
}
