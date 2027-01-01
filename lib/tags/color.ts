/**
 * Tag coloring. Tags reuse the folder/list rainbow palette so one vocabulary
 * colors the whole app: a stored palette name in `tags.color` wins, and null
 * falls back to the same deterministic id hash folders use, so a new tag is
 * colored without a write.
 *
 * Every badge class below is a complete, static Tailwind string. Never derive
 * these by interpolation: Tailwind only ships classes it can see in source.
 */

import {
  FOLDER_COLORS,
  folderColor,
  type FolderColor,
  type FolderColorName,
} from "@/lib/lists/folder-color";

/** The palette offered by the tag color menu. */
export const TAG_COLORS = FOLDER_COLORS;

/** Tag colors use the same stored vocabulary as folders. */
export type TagColorName = FolderColorName;

/** The palette entry to render for a tag (stored color or stable id hash). */
export function tagColor(
  tagId: string,
  storedColor?: FolderColorName | null,
): FolderColor {
  return folderColor(tagId, storedColor);
}

/** The palette name after `current`, going round (the row's color circle). */
export function nextTagColor(current: string): TagColorName {
  const index = TAG_COLORS.findIndex((entry) => entry.name === current);
  return TAG_COLORS[(index + 1) % TAG_COLORS.length].name;
}

/** Outlined badge: colored border and text, no fill. */
const TAG_BADGE_CLASS: Record<FolderColorName, string> = {
  red: "border border-red-400/60 text-red-300",
  orange: "border border-orange-400/60 text-orange-300",
  amber: "border border-amber-400/60 text-amber-300",
  green: "border border-green-400/60 text-green-300",
  teal: "border border-teal-400/60 text-teal-300",
  sky: "border border-sky-400/60 text-sky-300",
  indigo: "border border-indigo-400/60 text-indigo-300",
  violet: "border border-violet-400/60 text-violet-300",
  fuchsia: "border border-fuchsia-400/60 text-fuchsia-300",
  pink: "border border-pink-400/60 text-pink-300",
  brown: "border border-[#a9815c] text-[#dcb894]",
};

/** Static badge classes for a tag's current palette color. */
export function tagBadgeClass(
  tagId: string,
  storedColor?: FolderColorName | null,
): string {
  return TAG_BADGE_CLASS[tagColor(tagId, storedColor).name as FolderColorName];
}
