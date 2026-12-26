/**
 * A work address the web itself states for a person. Only an address at their
 * company's domain whose local part spells their name counts; none is ever
 * built or guessed. Pure.
 */

const ADDRESS = /[a-z0-9][a-z0-9._+-]*@[a-z0-9-]+(\.[a-z0-9-]+)+/gi;

const plain = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z ]/g, "");

/** The local parts that spell this name, best first. */
function spellings(fullName: string): string[] {
  const parts = plain(fullName).split(" ").filter(Boolean);
  if (parts.length < 2) return [];
  const first = parts[0]!;
  const last = parts[parts.length - 1]!;
  return [
    `${first}.${last}`,
    `${first}${last}`,
    `${first}_${last}`,
    `${first[0]}${last}`,
    `${first[0]}.${last}`,
    `${first}${last[0]}`,
    first,
    last,
  ];
}

export function pickPublicEmail(
  texts: readonly string[],
  fullName: string,
  domain: string,
): string | null {
  const host = domain.toLowerCase().replace(/^www\./, "");
  const found = new Set(
    texts
      .flatMap((text) => text.match(ADDRESS) ?? [])
      .map((address) => address.toLowerCase())
      .filter((address) => address.endsWith(`@${host}`)),
  );
  for (const local of spellings(fullName)) {
    if (found.has(`${local}@${host}`)) return `${local}@${host}`;
  }
  return null;
}
