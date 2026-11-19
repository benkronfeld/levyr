/**
 * Rainbow color assignment for sidebar folders.
 *
 * A folder may store one palette name in `folders.color`. When it does, that
 * color wins; otherwise (or when the stored value is not a known palette name)
 * the folder id is hashed to a stable slot in the fixed palette, so automatic
 * folders keep the same color across reloads and across the leads/companies
 * trees. Pure client-safe code.
 *
 * Every value below is a complete, static Tailwind class string. Never derive
 * these by interpolation: Tailwind only ships classes it can see in source.
 */

export interface FolderColor {
  /** Human-readable palette name, for tests and debugging. */
  readonly name: string;
  /** Folder icon tint on white (600/700-level, dark enough to read). */
  readonly icon: string;
  /** Small indicator dot next to the folder name. */
  readonly dot: string;
  /** Optional 2px left rail for the folder block. */
  readonly rail: string;
  /** Softer tint for list icons nested under this folder. */
  readonly nestedIcon: string;
}

/**
 * The rainbow palette, all dark/saturated enough to read on a white background.
 * Amber uses the 700 shade for text because 500/600 text is too light; dots
 * (non-text) use 500 everywhere. Brown is appended last and is opt-in only;
 * see `AUTOMATIC_COLOR_COUNT`.
 */
export const FOLDER_COLORS = [
  {
    name: "red",
    icon: "text-red-600",
    dot: "bg-red-500",
    rail: "bg-red-500",
    nestedIcon: "text-red-600 opacity-70",
  },
  {
    name: "orange",
    icon: "text-orange-600",
    dot: "bg-orange-500",
    rail: "bg-orange-500",
    nestedIcon: "text-orange-600 opacity-70",
  },
  {
    name: "amber",
    icon: "text-amber-700",
    dot: "bg-amber-500",
    rail: "bg-amber-500",
    nestedIcon: "text-amber-700 opacity-70",
  },
  {
    name: "green",
    icon: "text-green-600",
    dot: "bg-green-500",
    rail: "bg-green-500",
    nestedIcon: "text-green-600 opacity-70",
  },
  {
    name: "teal",
    icon: "text-teal-600",
    dot: "bg-teal-500",
    rail: "bg-teal-500",
    nestedIcon: "text-teal-600 opacity-70",
  },
  {
    name: "sky",
    icon: "text-sky-600",
    dot: "bg-sky-500",
    rail: "bg-sky-500",
    nestedIcon: "text-sky-600 opacity-70",
  },
  {
    name: "indigo",
    icon: "text-indigo-600",
    dot: "bg-indigo-500",
    rail: "bg-indigo-500",
    nestedIcon: "text-indigo-600 opacity-70",
  },
  {
    name: "violet",
    icon: "text-violet-600",
    dot: "bg-violet-500",
    rail: "bg-violet-500",
    nestedIcon: "text-violet-600 opacity-70",
  },
  {
    name: "fuchsia",
    icon: "text-fuchsia-600",
    dot: "bg-fuchsia-500",
    rail: "bg-fuchsia-500",
    nestedIcon: "text-fuchsia-600 opacity-70",
  },
  {
    name: "pink",
    icon: "text-pink-600",
    dot: "bg-pink-500",
    rail: "bg-pink-500",
    nestedIcon: "text-pink-600 opacity-70",
  },
  {
    name: "brown",
    icon: "text-[#8a5a2b]",
    dot: "bg-[#8a5a2b]",
    rail: "bg-[#8a5a2b]",
    nestedIcon: "text-[#8a5a2b] opacity-70",
  },
] as const satisfies readonly FolderColor[];

/**
 * The first ten palette entries are the original automatic colors. Automatic
 * assignment hashes only over these, so appending new opt-in colors (like
 * brown) never shifts the color of an existing folder. A stored color still
 * wins regardless of this bound — see `folderColor`.
 */
export const AUTOMATIC_COLOR_COUNT = 10;

/** The stored color vocabulary: one name per palette entry. */
export type FolderColorName = (typeof FOLDER_COLORS)[number]["name"];

/** The palette names as a non-empty tuple, for `z.enum` schemas. */
export const COLOR_NAMES = FOLDER_COLORS.map(
  (entry) => entry.name,
) as [FolderColorName, ...FolderColorName[]];

/** Narrows an arbitrary string (e.g. a submenu value) to a palette name. */
export function isFolderColorName(value: string): value is FolderColorName {
  return FOLDER_COLORS.some((entry) => entry.name === value);
}

/** FNV-1a 32-bit constants. */
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/**
 * Maps a folder id to a palette index with FNV-1a over its UTF-16 code units.
 * Deterministic and platform-independent (JS strings are always UTF-16), so
 * the color survives reloads and server/client renders unchanged.
 */
export function folderColorIndex(folderId: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let index = 0; index < folderId.length; index += 1) {
    hash ^= folderId.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return (hash >>> 0) % AUTOMATIC_COLOR_COUNT;
}

/**
 * The palette entry to render for a folder. A valid stored color wins;
 * `null`/`undefined` (automatic) or an unknown stored value falls back to the
 * stable id hash, so bad data can never break a render.
 */
export function folderColor(
  folderId: string,
  storedColor?: FolderColorName | null,
): FolderColor {
  if (storedColor) {
    const stored = FOLDER_COLORS.find((entry) => entry.name === storedColor);
    if (stored) return stored;
  }
  return FOLDER_COLORS[folderColorIndex(folderId)];
}
