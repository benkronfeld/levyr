/**
 * Pure helpers for the folder picker inside the list dialog: merge the
 * server-provided folders with ones created in the open dialog, and build the
 * searchable option list (including the inline "create folder" row).
 */

import { compareByName } from "./tree";
import type { Folder } from "./types";

export type FolderPickerOption =
  | { kind: "none" }
  | { kind: "folder"; folder: Folder }
  | { kind: "create"; name: string };

/**
 * Folders from the server plus any created while the dialog is open, deduped
 * by id and sorted with the same case-insensitive order as the sidebar.
 * An existing server folder always wins over a local copy with the same id.
 */
export function mergePickerFolders(
  folders: readonly Folder[],
  created: readonly Folder[],
): Folder[] {
  const seen = new Set(folders.map((folder) => folder.id));
  const merged = [...folders];

  for (const folder of created) {
    if (seen.has(folder.id)) continue;
    seen.add(folder.id);
    merged.push(folder);
  }

  return merged.sort(compareByName);
}

/**
 * Options for the current search text. An empty query offers "No folder" plus
 * every folder; a non-empty query keeps folders whose name contains it,
 * ignoring case, and adds a "create" row unless a folder already has that
 * exact name (again ignoring case), which is selected instead of duplicated.
 */
export function buildFolderPickerOptions(
  folders: readonly Folder[],
  query: string,
): FolderPickerOption[] {
  const trimmed = query.trim();
  const needle = trimmed.toLowerCase();

  const options: FolderPickerOption[] = [];
  if (needle === "") options.push({ kind: "none" });

  let exactMatch = false;
  for (const folder of folders) {
    const name = folder.name.toLowerCase();
    if (name === needle) exactMatch = true;
    if (needle === "" || name.includes(needle)) {
      options.push({ kind: "folder", folder });
    }
  }

  if (needle !== "" && !exactMatch) {
    options.push({ kind: "create", name: trimmed });
  }

  return options;
}

/** The folder whose name matches exactly, ignoring case and surrounding space. */
export function findFolderByExactName(
  folders: readonly Folder[],
  name: string,
): Folder | undefined {
  const needle = name.trim().toLowerCase();
  return folders.find((folder) => folder.name.toLowerCase() === needle);
}
