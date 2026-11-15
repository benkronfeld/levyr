/**
 * Audience list shapes shared by the UI, route handlers, and repositories.
 * Client-safe: no server-only imports.
 */

import type { FolderColorName } from "./folder-color";

/** A list holds either leads or companies; the two never mix. */
export type ListType = "leads" | "companies";

export interface Folder {
  id: string;
  name: string;
  type: ListType;
  /** Null means automatic: the color is derived from the folder id. */
  color: FolderColorName | null;
}

export interface AudienceList {
  id: string;
  name: string;
  type: ListType;
  /** Null means the list is unfiled. */
  folder_id: string | null;
  /** Total members; populated by the sidebar tree fetch. */
  member_count?: number;
}

export interface FolderGroup {
  folder: Folder;
  lists: AudienceList[];
}

/** The sidebar shape: named folders first, unfiled lists last. */
export interface ListTree {
  folders: FolderGroup[];
  unfiled: AudienceList[];
}
