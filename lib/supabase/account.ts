import "server-only";

import { randomUUID } from "node:crypto";

import { documentContentType, DOCUMENTS_BUCKET } from "@/lib/account/schema";
import {
  EMPTY_PROFILE,
  type Profile,
  type ProfileDocument,
} from "@/lib/account/types";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const PROFILE_COLUMNS =
  "full_name,photo,linkedin_url,instagram_url,github_url,website_url";
const DOCUMENT_COLUMNS = "id,file_name,content_type,size_bytes,created_at";

/** PostgREST and Postgres codes for a table the migration has not created. */
const MISSING_TABLE = new Set(["PGRST205", "42P01"]);

function fail(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

export interface Account {
  /** False until the profile migration is applied. */
  ready: boolean;
  profile: Profile;
  documents: ProfileDocument[];
}

export async function getAccount(): Promise<Account> {
  const db = supabaseAdmin();
  const [profile, documents] = await Promise.all([
    db.from("profile").select(PROFILE_COLUMNS).eq("id", 1).maybeSingle(),
    db
      .from("profile_documents")
      .select(DOCUMENT_COLUMNS)
      .order("created_at", { ascending: false }),
  ]);

  const error = profile.error ?? documents.error;
  if (error) {
    if (MISSING_TABLE.has(error.code)) {
      return { ready: false, profile: EMPTY_PROFILE, documents: [] };
    }
    throw fail("getAccount", error.message);
  }

  return {
    ready: true,
    profile: (profile.data as Profile | null) ?? EMPTY_PROFILE,
    documents: (documents.data ?? []) as ProfileDocument[],
  };
}

/**
 * The profile row alone, for the nav. Never throws: a failed read must not take
 * every page down with it, and the menu falls back to the sign-in email.
 */
export async function getProfile(): Promise<Profile> {
  try {
    const { data } = await supabaseAdmin()
      .from("profile")
      .select(PROFILE_COLUMNS)
      .eq("id", 1)
      .maybeSingle();
    return (data as Profile | null) ?? EMPTY_PROFILE;
  } catch {
    return EMPTY_PROFILE;
  }
}

export async function saveProfile(patch: Partial<Profile>): Promise<Profile> {
  const { data, error } = await supabaseAdmin()
    .from("profile")
    .upsert({ ...patch, id: 1, updated_at: new Date().toISOString() })
    .select(PROFILE_COLUMNS)
    .single();
  if (error) throw fail("saveProfile", error.message);
  return data as Profile;
}

/** A signed URL the browser uploads one new file to. */
export async function createDocumentUpload(extension: "pdf" | "doc" | "docx") {
  const path = `${randomUUID()}.${extension}`;
  const { data, error } = await supabaseAdmin()
    .storage.from(DOCUMENTS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    throw fail("createDocumentUpload", error?.message ?? "no_data");
  }
  return {
    bucket: DOCUMENTS_BUCKET,
    path,
    token: data.token,
    content_type: documentContentType(extension),
  };
}

/** Records an uploaded file, with the size and type Storage actually holds. */
export async function recordDocument(input: {
  file_name: string;
  path: string;
}): Promise<ProfileDocument | null> {
  const db = supabaseAdmin();
  const info = await db.storage.from(DOCUMENTS_BUCKET).info(input.path);
  if (info.error || !info.data) return null;

  const { data, error } = await db
    .from("profile_documents")
    .insert({
      file_name: input.file_name,
      storage_path: input.path,
      content_type: info.data.contentType ?? "application/octet-stream",
      size_bytes: info.data.size ?? 0,
    })
    .select(DOCUMENT_COLUMNS)
    .single();
  if (error) throw fail("recordDocument", error.message);
  return data as ProfileDocument;
}

async function findDocument(id: string) {
  const { data, error } = await supabaseAdmin()
    .from("profile_documents")
    .select("storage_path,file_name,content_type")
    .eq("id", id)
    .maybeSingle();
  if (error) throw fail("findDocument", error.message);
  return data as {
    storage_path: string;
    file_name: string;
    content_type: string;
  } | null;
}

/** A one-minute link; PDFs open in the browser, Word files download. */
export async function documentUrl(id: string): Promise<string | null> {
  const found = await findDocument(id);
  if (!found) return null;
  const { data, error } = await supabaseAdmin()
    .storage.from(DOCUMENTS_BUCKET)
    .createSignedUrl(
      found.storage_path,
      60,
      found.content_type === "application/pdf"
        ? undefined
        : { download: found.file_name },
    );
  if (error || !data) throw fail("documentUrl", error?.message ?? "no_data");
  return data.signedUrl;
}

/** The file goes first, so a failure never leaves an unlisted file behind. */
export async function deleteDocument(id: string): Promise<boolean> {
  const found = await findDocument(id);
  if (!found) return false;

  const db = supabaseAdmin();
  const removed = await db.storage
    .from(DOCUMENTS_BUCKET)
    .remove([found.storage_path]);
  if (removed.error) throw fail("deleteDocument", removed.error.message);

  const { error } = await db.from("profile_documents").delete().eq("id", id);
  if (error) throw fail("deleteDocument", error.message);
  return true;
}
