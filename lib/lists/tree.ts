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
 * Builds the sidebar tree: every folder (even an empty one) appears sorted by
 * name with its lists sorted by name, then the unfiled lists sorted by name.
 * A list whose folder_id does not match a folder of the same type is treated
 * as unfiled rather than dropped.
 */
export function groupListTree(
  folders: readonly Folder[],
  lists: readonly AudienceList[],
): ListTree {
  const groups: FolderGroup[] = [...folders]
    .sort(compareByName)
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

  for (const group of groups) group.lists.sort(compareByName);
  unfiled.sort(compareByName);

  return { folders: groups, unfiled };
}

/** Every list in tree order: folder contents first, then unfiled. */
export function flattenLists(tree: ListTree): AudienceList[] {
  const flattened: AudienceList[] = [];
  for (const group of tree.folders) flattened.push(...group.lists);
  flattened.push(...tree.unfiled);
  return flattened;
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
