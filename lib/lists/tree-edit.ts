/**
 * Pure tree edits for the sidebar's drag-and-drop. Client-safe: no server-only
 * imports. An edit that cannot be applied (an unknown container or a set that
 * does not match) returns the input tree unchanged, so callers can always
 * render the result.
 */

import type { AudienceList, FolderGroup, ListTree } from "./types";

/** The container key for lists that are not filed in a folder. */
export const UNFILED_CONTAINER = "unfiled";

/** The lists in one container, in tree order; empty when it is unknown. */
export function containerLists(
  tree: ListTree,
  container: string,
): AudienceList[] {
  if (container === UNFILED_CONTAINER) return tree.unfiled;
  return (
    tree.folders.find((group) => group.folder.id === container)?.lists ?? []
  );
}

/** The list ids of one container, in tree order. */
export function containerListIds(
  tree: ListTree,
  container: string,
): string[] {
  return containerLists(tree, container).map((list) => list.id);
}

function hasContainer(tree: ListTree, container: string): boolean {
  if (container === UNFILED_CONTAINER) return true;
  return tree.folders.some((group) => group.folder.id === container);
}

function withContainer(
  tree: ListTree,
  container: string,
  lists: AudienceList[],
): ListTree {
  if (container === UNFILED_CONTAINER) return { ...tree, unfiled: lists };

  let found = false;
  const folders = tree.folders.map((group) => {
    if (group.folder.id !== container) return group;
    found = true;
    return { ...group, lists };
  });
  return found ? { ...tree, folders } : tree;
}

/** Applies `ids` as the order of one container; unchanged when they differ. */
function orderedLists(
  lists: AudienceList[],
  ids: readonly string[],
): AudienceList[] | null {
  const byId = new Map(lists.map((list) => [list.id, list]));
  const next = ids.map((id) => byId.get(id));
  if (next.length !== lists.length) return null;
  if (next.some((list) => list === undefined)) return null;
  return next as AudienceList[];
}

/** Replaces the folder order; returns the input unchanged if ids do not match. */
export function withFolderOrder(
  tree: ListTree,
  ids: readonly string[],
): ListTree {
  const byId = new Map(tree.folders.map((group) => [group.folder.id, group]));
  const folders = ids.map((id) => byId.get(id));
  if (folders.length !== tree.folders.length) return tree;
  if (folders.some((group) => group === undefined)) return tree;
  return { ...tree, folders: folders as FolderGroup[] };
}

/** Replaces the order of one list container; unchanged if ids do not match. */
export function withListOrder(
  tree: ListTree,
  container: string,
  ids: readonly string[],
): ListTree {
  const next = orderedLists(containerLists(tree, container), ids);
  return next === null ? tree : withContainer(tree, container, next);
}

/**
 * Moves one list to another container at the position given by `targetIds`,
 * which is the target container's complete order including the moved list.
 * The source loses the list and the target gains it; a same-container call is
 * just a reorder. Unchanged when the list or the target container is missing,
 * or when `targetIds` does not match the target container plus the move.
 */
export function withListMove(
  tree: ListTree,
  movedId: string,
  fromContainer: string,
  toContainer: string,
  targetIds: readonly string[],
): ListTree {
  const source = containerLists(tree, fromContainer);
  const moved = source.find((list) => list.id === movedId);
  if (moved === undefined) return tree;
  if (fromContainer === toContainer) {
    return withListOrder(tree, toContainer, targetIds);
  }
  if (!hasContainer(tree, toContainer)) return tree;

  const target = containerLists(tree, toContainer);
  const movedList: AudienceList = {
    ...moved,
    folder_id:
      toContainer === UNFILED_CONTAINER ? null : toContainer,
  };
  const targetPool = new Map(
    [...target, movedList].map((list) => [list.id, list]),
  );
  const targetNext = targetIds.map((id) => targetPool.get(id));
  if (targetNext.length !== target.length + 1) return tree;
  if (targetNext.some((list) => list === undefined)) return tree;

  const sourceNext = source.filter((list) => list.id !== movedId);
  return withContainer(
    withContainer(tree, fromContainer, sourceNext),
    toContainer,
    targetNext as AudienceList[],
  );
}
