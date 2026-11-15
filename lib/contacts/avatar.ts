/**
 * Initials and color tones for contact avatars.
 *
 * The tone is derived from the record id, never from render order, so a
 * person or company keeps the same color across reloads and between server
 * and client renders. Pure client-safe code.
 *
 * Every Tailwind class below is a complete, static string. Never derive these
 * by interpolation: Tailwind only ships classes it can see in source.
 */

export interface AvatarTone {
  /** Human-readable palette name, for tests and debugging. */
  readonly name: string;
  /** Pastel background for the circular avatar. */
  readonly bg: string;
  /** Darker text color that reads on the pastel background. */
  readonly text: string;
}

/** Soft pastel backgrounds paired with darker text for a minimal white UI. */
export const AVATAR_TONES = [
  { name: "rose", bg: "bg-rose-100", text: "text-rose-700" },
  { name: "orange", bg: "bg-orange-100", text: "text-orange-700" },
  { name: "amber", bg: "bg-amber-100", text: "text-amber-700" },
  { name: "green", bg: "bg-green-100", text: "text-green-700" },
  { name: "teal", bg: "bg-teal-100", text: "text-teal-700" },
  { name: "sky", bg: "bg-sky-100", text: "text-sky-700" },
  { name: "indigo", bg: "bg-indigo-100", text: "text-indigo-700" },
  { name: "violet", bg: "bg-violet-100", text: "text-violet-700" },
  { name: "fuchsia", bg: "bg-fuchsia-100", text: "text-fuchsia-700" },
  { name: "pink", bg: "bg-pink-100", text: "text-pink-700" },
] as const satisfies readonly AvatarTone[];

/** FNV-1a 32-bit constants. */
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** The first code point of a string, so surrogate pairs never split. */
function firstCodePoint(value: string): string {
  const [first = ""] = Array.from(value);
  return first;
}

/**
 * Avatar initials for a person: the first code point of the first and last
 * whitespace-separated words, uppercased. A single word yields one letter and
 * an empty or whitespace-only name yields "?".
 */
export function personInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => word !== "");
  if (words.length === 0) return "?";

  const first = firstCodePoint(words[0]);
  if (words.length === 1) return first.toUpperCase();

  const last = firstCodePoint(words[words.length - 1]);
  return (first + last).toUpperCase();
}

/**
 * Avatar initial for a company: the first non-space character, uppercased.
 * An empty or whitespace-only name yields "?".
 */
export function companyInitial(name: string): string {
  const trimmed = name.trim();
  if (trimmed === "") return "?";

  return firstCodePoint(trimmed).toUpperCase();
}

/**
 * Maps a seed (the record id) to a palette index with FNV-1a over its UTF-16
 * code units. Deterministic and platform-independent, so the color survives
 * reloads and server/client renders unchanged.
 */
export function avatarToneIndex(seed: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return (hash >>> 0) % AVATAR_TONES.length;
}

/** The stable palette entry to render for a record id. */
export function avatarTone(seed: string): AvatarTone {
  return AVATAR_TONES[avatarToneIndex(seed)];
}
