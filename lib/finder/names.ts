/** Name and profile-link helpers for the finder. Client-safe. */

/** The finder matches plain letters: "Lütke" is sent as "Lutke". */
function plainLetters(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "");
}

const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "mx", "prof"]);
const SUFFIXES = new Set(
  "jr sr ii iii iv phd md mba cfa cpa pe pmp esq jd dds rn".split(" "),
);
/** Words that belong to the surname after them: "van der Berg". */
const PARTICLES = new Set(
  "al bin da de del della den der di dos du el la le st ten ter van von".split(
    " ",
  ),
);

const bare = (word: string) => word.toLowerCase().replace(/\./g, "");

/**
 * Splits a full name into the parts the finder takes, without the titles,
 * nicknames and credentials that would spoil the address. A name with one
 * token cannot be looked up by name, so it returns null.
 */
export function splitFullName(
  fullName: string,
): { first: string; middle?: string; last: string } | null {
  const stated = plainLetters(fullName).replace(/\([^)]*\)|"[^"]*"|“[^”]*”/g, " ");
  const [head = "", tail = ""] = stated.split(",").map((part) => part.trim());
  // "Doe, Jane" is surname first; anything else after a comma is a credential.
  const surnameFirst =
    !/\s/.test(head) && tail !== "" && !SUFFIXES.has(bare(tail));
  const parts = (surnameFirst ? `${tail} ${head}` : head)
    .split(/\s+/)
    .filter(Boolean);
  while (parts.length > 2 && HONORIFICS.has(bare(parts[0]))) parts.shift();
  while (parts.length > 2 && SUFFIXES.has(bare(parts.at(-1)!))) parts.pop();
  if (parts.length < 2) return null;

  let start = parts.length - 1;
  while (start > 1 && PARTICLES.has(bare(parts[start - 1]))) start -= 1;
  const middle = parts.slice(1, start).join(" ").replace(/\./g, "");
  return {
    first: parts[0],
    ...(middle === "" ? {} : { middle }),
    last: parts.slice(start).join(" "),
  };
}

/** The finder takes a profile URL, not the bare LinkedIn slug. */
export function linkedinProfileUrl(handle: string): string {
  const trimmed = handle.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://www.linkedin.com/in/${trimmed.replace(/^\/+|\/+$/g, "")}`;
}

