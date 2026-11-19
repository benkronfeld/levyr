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

/** Light tinted badge; dark enough text to read on the tint. */
const TAG_BADGE_CLASS: Record<FolderColorName, string> = {
  red: "border-red-200 bg-red-50 text-red-800",
  orange: "border-orange-200 bg-orange-50 text-orange-800",
  amber: "border-amber-200 bg-amber-50 text-amber-900",
  green: "border-green-200 bg-green-50 text-green-800",
  teal: "border-teal-200 bg-teal-50 text-teal-800",
  sky: "border-sky-200 bg-sky-50 text-sky-800",
  indigo: "border-indigo-200 bg-indigo-50 text-indigo-800",
  violet: "border-violet-200 bg-violet-50 text-violet-800",
  fuchsia: "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800",
  pink: "border-pink-200 bg-pink-50 text-pink-800",
  brown: "border-[#e2c3a0] bg-[#f8f1e7] text-[#8a5a2b]",
};

/** Static badge classes for a tag's current palette color. */
export function tagBadgeClass(
  tagId: string,
  storedColor?: FolderColorName | null,
): string {
  return TAG_BADGE_CLASS[tagColor(tagId, storedColor).name as FolderColorName];
}
