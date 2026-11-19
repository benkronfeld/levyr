import type { AudienceList, Folder, FolderGroup, ListTree } from "./types";

/**
 * Deterministic, case-insensitive name ordering. The case-sensitive fallback
 * keeps the result stable for names differing only in case.
 */
export function compareByName(
  a: { name: string },
  b: { name: string },
): number {
  const left = a.name.toLowerCase();
  const right = b.name.toLowerCase();
  if (left < right) return -1;
  if (left > right) return 1;
  if (a.name < b.name) return -1;
  if (a.name > b.name) return 1;
  return 0;
}

/**
 * Effective sidebar order: `position asc nulls last`, then `compareByName`.
 * Items created after a reorder have no position yet, so they sort after the
 * positioned siblings; when every position is null this is plain alphabetical
 * order.
 */
export function compareByPosition(
  a: { name: string; position?: number | null },
  b: { name: string; position?: number | null },
): number {
  const left = a.position ?? null;
  const right = b.position ?? null;
  if (left !== right) {
    if (left === null) return 1;
    if (right === null) return -1;
    return left - right;
  }
  return compareByName(a, b);
}

/**
 * Builds the sidebar tree: every folder (even an empty one) appears in
 * position/name order with its lists in position/name order, then the unfiled
 * lists in position/name order. A list whose folder_id does not match a folder
 * of the same type is treated as unfiled rather than dropped.
 */
export function groupListTree(
  folders: readonly Folder[],
  lists: readonly AudienceList[],
): ListTree {
  const groups: FolderGroup[] = [...folders]
    .sort(compareByPosition)
    .map((folder) => ({ folder, lists: [] }));

  const byFolderId = new Map<string, FolderGroup>();
  for (const group of groups) byFolderId.set(group.folder.id, group);

  const unfiled: AudienceList[] = [];
  for (const list of lists) {
    const group =
      list.folder_id === null ? undefined : byFolderId.get(list.folder_id);
    if (group === undefined) unfiled.push(list);
    else group.lists.push(list);
  }

  for (const group of groups) group.lists.sort(compareByPosition);
  unfiled.sort(compareByPosition);

  return { folders: groups, unfiled };
}

export interface ListGroup {
  key: string;
  label: string;
  lists: AudienceList[];
}

/**
 * Picker groups: every non-empty folder, then unfiled lists. Empty folders
 * carry nothing to choose, so they are left out.
 */
export function listGroups(tree: ListTree): ListGroup[] {
  const groups: ListGroup[] = tree.folders
    .filter((group) => group.lists.length > 0)
    .map((group) => ({
      key: group.folder.id,
      label: group.folder.name,
      lists: group.lists,
    }));

  if (tree.unfiled.length > 0) {
    groups.push({ key: "unfiled", label: "Unfiled", lists: tree.unfiled });
  }

  return groups;
}

/** Every list in tree order: folder contents first, then unfiled. */
export function flattenLists(tree: ListTree): AudienceList[] {
  const flattened: AudienceList[] = [];
  for (const group of tree.folders) flattened.push(...group.lists);
  flattened.push(...tree.unfiled);
  return flattened;
}

/**
 * The folder a list is filed in, or null when the list is unfiled or its
 * folder is no longer in the tree.
 */
export function folderForList(
  tree: ListTree,
  list: AudienceList,
): Folder | null {
  if (list.folder_id === null) return null;
  return (
    tree.folders.find((group) => group.folder.id === list.folder_id)?.folder ??
    null
  );
}

/**
 * The name of the folder a list is filed in, or null when the list is unfiled
 * or its folder is no longer in the tree.
 */
export function folderNameForList(
  tree: ListTree,
  list: AudienceList,
): string | null {
  return folderForList(tree, list)?.name ?? null;
}

/**
 * The list the page should show: the requested one when it exists, otherwise
 * the first list in the tree, otherwise null (nothing to select).
 */
export function resolveSelectedList(
  tree: ListTree,
  requestedId: string | null | undefined,
): AudienceList | null {
  const flattened = flattenLists(tree);
  if (requestedId) {
    const match = flattened.find((list) => list.id === requestedId);
    if (match !== undefined) return match;
  }
  return flattened[0] ?? null;
}
