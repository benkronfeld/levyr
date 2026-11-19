import { randomUUID } from "node:crypto";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { env } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  attachmentPublicUrl,
  buildStoragePath,
  EMAIL_ATTACHMENTS_BUCKET,
  isImageUpload,
  uploadRequestSchema,
} from "@/lib/uploads/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/**
 * POST /api/uploads — owner-only. Validates the file metadata and returns a
 * short-lived signed upload URL for one random object path. The browser sends
 * the bytes to Storage directly, so Vercel's request-body cap never applies.
 */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = uploadRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  const { content_type, file_name } = parsed.data;
  const path = buildStoragePath(content_type, randomUUID());

  try {
    const { data, error } = await supabaseAdmin()
      .storage.from(EMAIL_ATTACHMENTS_BUCKET)
      .createSignedUploadUrl(path);

    if (error !== null || data === null) {
      console.error(
        "POST /api/uploads signed-url failed:",
        error?.message ?? "no_data",
      );
      return apiError("storage_error", 500, {
        message: "Could not prepare the upload. Try again.",
      });
    }

    return json({
      bucket: EMAIL_ATTACHMENTS_BUCKET,
      path,
      token: data.token,
      signed_url: data.signedUrl,
      public_url: attachmentPublicUrl(env.supabaseUrl(), path),
      file_name,
      content_type,
      kind: isImageUpload(content_type) ? "image" : "file",
    });
  } catch (error) {
    logFailure("POST /api/uploads", error);
    return apiError("internal_error", 500);
  }
}
