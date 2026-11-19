/**
 * Custom tag shapes. Tags are one shared vocabulary owned by the companies
 * screen. Client-safe: no server-only imports.
 */

import type { FolderColorName } from "@/lib/lists/folder-color";

export interface Tag {
  id: string;
  name: string;
  /** Stored palette name; null (or an unknown value) falls back to the id hash. */
  color: FolderColorName | null;
}

/** Case-insensitive name order with a stable exact-name tiebreak. */
export function compareTags(a: Tag, b: Tag): number {
  const left = a.name.toLowerCase();
  const right = b.name.toLowerCase();
  if (left < right) return -1;
  if (left > right) return 1;
  if (a.name < b.name) return -1;
  if (a.name > b.name) return 1;
  return 0;
}
