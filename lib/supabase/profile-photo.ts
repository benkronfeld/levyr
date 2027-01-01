import "server-only";

import { randomUUID } from "node:crypto";

import {
  isPhotoType,
  MAX_PHOTO_BYTES,
  PHOTO_TYPES,
  PHOTOS_BUCKET,
  type PhotoCrop,
  type PhotoType,
} from "@/lib/account/photo";
import type { Profile } from "@/lib/account/types";
import { PROFILE_COLUMNS } from "@/lib/supabase/account";
import { supabaseAdmin } from "@/lib/supabase/admin";

/*
 * The profile photo's original and crop settings (M25). Read apart from
 * `getProfile()`, which the nav uses: before the migration is applied, only
 * photo editing is affected.
 */

/** PostgREST and Postgres codes for a column or table not yet created. */
const MISSING_SCHEMA = new Set(["PGRST204", "PGRST205", "42703", "42P01"]);

function fail(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

interface Source {
  ready: boolean;
  path: string | null;
  crop: unknown;
}

async function readSource(): Promise<Source> {
  const { data, error } = await supabaseAdmin()
    .from("profile")
    .select("photo_original_path,photo_crop")
    .eq("id", 1)
    .maybeSingle();
  if (error) {
    if (MISSING_SCHEMA.has(error.code)) {
      return { ready: false, path: null, crop: null };
    }
    throw fail("readPhotoSource", error.message);
  }
  const row = data as {
    photo_original_path: string | null;
    photo_crop: unknown;
  } | null;
  return {
    ready: true,
    path: row?.photo_original_path ?? null,
    crop: row?.photo_crop ?? null,
  };
}

/** For the settings page, so it never throws. */
export async function getPhotoSource(): Promise<{
  ready: boolean;
  hasOriginal: boolean;
}> {
  try {
    const { ready, path } = await readSource();
    return { ready, hasOriginal: path !== null };
  } catch {
    return { ready: false, hasOriginal: false };
  }
}

/** A failure only leaves an unreferenced file behind, so it is not reported. */
async function removeObject(path: string): Promise<void> {
  try {
    await supabaseAdmin().storage.from(PHOTOS_BUCKET).remove([path]);
  } catch {
    // Best effort.
  }
}

/**
 * Removes a new upload that was not saved. It is kept if it is the recorded
 * original (a retried save), or if that cannot be checked.
 */
async function discardUpload(path: string): Promise<void> {
  try {
    if ((await readSource()).path === path) return;
  } catch {
    return;
  }
  await removeObject(path);
}

/** A signed URL the browser uploads one new original to. */
export async function createPhotoUpload(contentType: PhotoType) {
  const path = `${randomUUID()}.${PHOTO_TYPES[contentType]}`;
  const { data, error } = await supabaseAdmin()
    .storage.from(PHOTOS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    throw fail("createPhotoUpload", error?.message ?? "no_data");
  }
  return {
    bucket: PHOTOS_BUCKET,
    path,
    token: data.token,
    content_type: contentType,
  };
}

/**
 * Records an uploaded original with its crop, then deletes the one it replaces.
 * Null when Storage does not hold an acceptable file at `path`.
 */
export async function savePhoto(input: {
  path: string;
  crop: PhotoCrop;
  photo: string;
}): Promise<Profile | null> {
  const db = supabaseAdmin();
  let previous: string | null;
  let saved: Profile;
  try {
    previous = (await readSource()).path;

    const info = await db.storage.from(PHOTOS_BUCKET).info(input.path);
    const size = info.data?.size ?? 0;
    if (
      info.error ||
      !isPhotoType(info.data?.contentType ?? "") ||
      size <= 0 ||
      size > MAX_PHOTO_BYTES
    ) {
      await discardUpload(input.path);
      return null;
    }

    const { data, error } = await db
      .from("profile")
      .upsert({
        id: 1,
        photo: input.photo,
        photo_original_path: input.path,
        photo_crop: input.crop,
        updated_at: new Date().toISOString(),
      })
      .select(PROFILE_COLUMNS)
      .single();
    if (error) throw fail("savePhoto", error.message);
    saved = data as Profile;
  } catch (error) {
    await discardUpload(input.path);
    throw error;
  }

  if (previous !== null && previous !== input.path) {
    await removeObject(previous);
  }
  return saved;
}

/**
 * Removes the photo and its original. Before the migration is applied there is
 * only the photo to clear.
 */
export async function removePhoto(): Promise<Profile> {
  const { ready, path } = await readSource();
  const { data, error } = await supabaseAdmin()
    .from("profile")
    .upsert({
      id: 1,
      photo: null,
      ...(ready ? { photo_original_path: null, photo_crop: null } : {}),
      updated_at: new Date().toISOString(),
    })
    .select(PROFILE_COLUMNS)
    .single();
  if (error) throw fail("removePhoto", error.message);
  if (path !== null) await removeObject(path);
  return data as Profile;
}
