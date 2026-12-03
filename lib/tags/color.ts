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

/** Solid filled badge with black text, no border. */
const TAG_BADGE_CLASS: Record<FolderColorName, string> = {
  red: "bg-red-200 text-black",
  orange: "bg-orange-200 text-black",
  amber: "bg-amber-200 text-black",
  green: "bg-green-200 text-black",
  teal: "bg-teal-200 text-black",
  sky: "bg-sky-200 text-black",
  indigo: "bg-indigo-200 text-black",
  violet: "bg-violet-200 text-black",
  fuchsia: "bg-fuchsia-200 text-black",
  pink: "bg-pink-200 text-black",
  brown: "bg-[#f0ddc0] text-black",
};

/** Static badge classes for a tag's current palette color. */
export function tagBadgeClass(
  tagId: string,
  storedColor?: FolderColorName | null,
): string {
  return TAG_BADGE_CLASS[tagColor(tagId, storedColor).name as FolderColorName];
}
