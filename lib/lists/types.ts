/**
 * Audience list shapes shared by the UI, route handlers, and repositories.
 * Client-safe: no server-only imports.
 */

/** A list holds either leads or companies; the two never mix. */
export type ListType = "leads" | "companies";

export interface Folder {
  id: string;
  name: string;
  type: ListType;
}

export interface AudienceList {
  id: string;
  name: string;
  type: ListType;
  /** Null means the list is unfiled. */
  folder_id: string | null;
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
