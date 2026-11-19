/**
 * Pure reorder helpers shared by the sidebar list/folder drag-and-drop and the
 * lead/company table row drag-and-drop. Client-safe: no server-only imports.
 *
 * The id order is always the full sibling order, so callers persist positions
 * by writing `index` for each id in the returned array.
 */

/**
 * Returns a new array with `movedId` placed immediately before `beforeId`.
 * `beforeId === null` appends the moved id to the end (dropping after the last
 * row). Moving an id before itself is a no-op.
 *
 * Throws when either id is absent from `ids`; callers should only pass ids
 * from the rendered sibling set.
 */
export function moveIdBefore(
  ids: readonly string[],
  movedId: string,
  beforeId: string | null,
): string[] {
  if (beforeId === movedId) return [...ids];

  if (!ids.includes(movedId)) {
    throw new Error("reorder: moved id is not in the list");
  }
  if (beforeId !== null && !ids.includes(beforeId)) {
    throw new Error("reorder: target id is not in the list");
  }

  const next = ids.filter((id) => id !== movedId);
  const insertAt = beforeId === null ? next.length : next.indexOf(beforeId);
  next.splice(insertAt, 0, movedId);
  return next;
}

/**
 * Returns a new array with `movedId` placed immediately after `afterId`.
 * `afterId === null` places the moved id first (dropping above the first row).
 * Moving an id after itself is a no-op.
 *
 * Throws when either id is absent from `ids`.
 */
export function moveIdAfter(
  ids: readonly string[],
  movedId: string,
  afterId: string | null,
): string[] {
  if (afterId === movedId) return [...ids];
  if (!ids.includes(movedId)) {
    throw new Error("reorder: moved id is not in the list");
  }
  if (afterId === null) return moveIdBefore(ids, movedId, ids[0] ?? null);
  if (!ids.includes(afterId)) {
    throw new Error("reorder: target id is not in the list");
  }
  return moveIdBefore(ids, movedId, idAfter(ids, afterId));
}

/**
 * The id that immediately follows `id` in `ids`, or null when it is last.
 * This is the `beforeId` for moving `id` one slot up, or the drop target for
 * the row below it.
 */
export function idAfter(
  ids: readonly string[],
  id: string,
): string | null {
  const index = ids.indexOf(id);
  if (index === -1 || index === ids.length - 1) return null;
  return ids[index + 1] ?? null;
}

/**
 * The id that immediately precedes `id` in `ids`, or null when it is first.
 * Useful as the anchor for keyboard reordering one slot down.
 */
export function idBefore(
  ids: readonly string[],
  id: string,
): string | null {
  const index = ids.indexOf(id);
  if (index <= 0) return null;
  return ids[index - 1] ?? null;
}
