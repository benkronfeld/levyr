/**
 * Request shape for the People/Companies row reorder endpoint and the pure
 * visible-order helper its workspaces use. Client-safe: the schema is shared
 * by the route handler and the tests, and `mergeRowOrder` runs in the browser.
 */

import { z } from "zod";

/** Exactly one insertion anchor: immediately before or after a member id. */
export type MemberAnchor = { beforeId: string } | { afterId: string };

export interface MemberOrderInput {
  moved_id: string;
  anchor: MemberAnchor;
}

const memberIdSchema = z.uuid("Choose a valid item.");

/**
 * `{ moved_id }` plus exactly one of `before_id` (place the moved member
 * immediately before it) or `after_id` (immediately after it). Both or neither
 * is a malformed body.
 */
export const memberOrderSchema = z
  .object({
    moved_id: memberIdSchema,
    before_id: memberIdSchema.optional(),
    after_id: memberIdSchema.optional(),
  })
  .refine(
    (value) =>
      (value.before_id === undefined) !== (value.after_id === undefined),
    {
      message: "Provide exactly one of before_id or after_id.",
      path: ["before_id"],
    },
  )
  .transform((value): MemberOrderInput => {
    if (value.before_id !== undefined) {
      return {
        moved_id: value.moved_id,
        anchor: { beforeId: value.before_id },
      };
    }
    if (value.after_id === undefined) {
      // Unreachable after the refinement; keeps the transform total.
      throw new Error("member order: missing anchor");
    }
    return { moved_id: value.moved_id, anchor: { afterId: value.after_id } };
  });

/**
 * Applies a local row-order override to the ids currently rendered: override
 * ids that are still present keep their override order, then any ids the
 * override does not mention (a newly created row, or one that arrived with a
 * refresh) are appended in their natural order. Override ids that are no
 * longer present are dropped. A null override returns the natural order.
 */
export function mergeRowOrder(
  ids: readonly string[],
  order: readonly string[] | null,
): string[] {
  if (order === null) return [...ids];

  const present = new Set(ids);
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const id of order) {
    if (!present.has(id) || seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
  }

  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
  }

  return merged;
}
