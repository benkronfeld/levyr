import "server-only";

import {
  normalizeTagName,
  tagNameKey,
} from "@/lib/companies/tags";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { DataError, isUniqueViolation } from "@/lib/supabase/pg-errors";
import type { TagUpdateInput } from "@/lib/tags/schema";
import { tagNameTaken, type Tag } from "@/lib/tags/types";

const TAG_COLUMNS = "id,name,color";

/** All tags, sorted by name. */
export async function listTags(): Promise<Tag[]> {
  const { data, error } = await supabaseAdmin()
    .from("tags")
    .select(TAG_COLUMNS)
    .order("name", { ascending: true });

  if (error) throw new Error(`listTags failed: ${error.message}`);
  return (data ?? []) as unknown as Tag[];
}

export async function getTag(id: string): Promise<Tag | null> {
  const { data, error } = await supabaseAdmin()
    .from("tags")
    .select(TAG_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`getTag failed: ${error.message}`);
  return (data as unknown as Tag | null) ?? null;
}

/**
 * Renames and/or recolors a tag. A null color restores the automatic id-hash
 * color; a name another tag has (ignoring case) throws `duplicate_tag`.
 * Returns null when the tag no longer exists.
 */
export async function updateTag(
  id: string,
  changes: TagUpdateInput,
): Promise<Tag | null> {
  if (changes.name !== undefined) {
    if (tagNameTaken(await listTags(), id, changes.name)) {
      throw new DataError("duplicate_tag");
    }
  }

  const { data, error } = await supabaseAdmin()
    .from("tags")
    .update(changes)
    .eq("id", id)
    .select(TAG_COLUMNS)
    .maybeSingle();

  if (error) {
    if (isUniqueViolation(error)) throw new DataError("duplicate_tag");
    throw new Error(`updateTag failed: ${error.message}`);
  }
  return (data as unknown as Tag | null) ?? null;
}

/**
 * Deletes a tag everywhere; its company links go with it (cascade). Returns
 * false when the tag no longer exists.
 */
export async function deleteTag(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("tags")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`deleteTag failed: ${error.message}`);
  return data !== null;
}

export interface CreateOrGetTagResult {
  tag: Tag;
  created: boolean;
}

/**
 * Finds an existing tag by case-insensitive name or inserts a new one.
 *
 * The comparison happens in JS (via `tagNameKey`) instead of a SQL ILIKE so a
 * user-supplied name can never act as a wildcard. The unique index on
 * `lower(name)` still covers the race between two concurrent creates: a 23505
 * is resolved by reading the winner back.
 */
export async function createOrGetTag(
  name: string,
): Promise<CreateOrGetTagResult> {
  const normalized = normalizeTagName(name);
  if (normalized === null) {
    throw new DataError("tag_not_found", "Enter a valid tag name.");
  }

  const key = tagNameKey(normalized);
  const existing = (await listTags()).find(
    (tag) => tagNameKey(tag.name) === key,
  );
  if (existing !== undefined) return { tag: existing, created: false };

  const { data, error } = await supabaseAdmin()
    .from("tags")
    .insert({ name: normalized })
    .select(TAG_COLUMNS)
    .single();

  if (error) {
    if (isUniqueViolation(error)) {
      const winner = (await listTags()).find(
        (tag) => tagNameKey(tag.name) === key,
      );
      if (winner !== undefined) return { tag: winner, created: false };
      throw new DataError("tag_not_found", "Tag could not be read back.");
    }
    throw new Error(`createOrGetTag insert failed: ${error.message}`);
  }

  const tag = data as unknown as Tag | null;
  if (tag === null) {
    throw new Error("createOrGetTag could not read the new tag");
  }
  return { tag, created: true };
}
