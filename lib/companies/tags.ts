export const MAX_TAG_NAME_LENGTH = 50;

const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/;

/**
 * Canonical tag name: trim, collapse internal whitespace to single spaces, and
 * reject empty, control-character, or over-50-character input.
 *
 * Returns null when the value cannot be stored as a tag.
 */
export function normalizeTagName(raw: string): string | null {
  if (CONTROL_CHARS.test(raw)) return null;

  const collapsed = raw.replace(/\s+/g, " ").trim();
  if (collapsed === "") return null;
  if (collapsed.length > MAX_TAG_NAME_LENGTH) return null;

  return collapsed;
}

/** Case-insensitive key used to detect duplicate tags ("Acme" == "acme"). */
export function tagNameKey(name: string): string {
  return name.trim().toLowerCase();
}

export interface TagDiff {
  add: string[];
  remove: string[];
}

/**
 * Compares two tag-id selections. Duplicates are ignored; order follows the
 * next list for additions and the current list for removals.
 */
export function diffTags(
  currentIds: readonly string[],
  nextIds: readonly string[],
): TagDiff {
  const current = new Set(currentIds);
  const next = new Set(nextIds);

  return {
    add: [...next].filter((id) => !current.has(id)),
    remove: [...current].filter((id) => !next.has(id)),
  };
}
