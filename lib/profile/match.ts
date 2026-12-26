/**
 * Company-name matching, for a company's contacts. Pure and client-safe.
 */

const LEGAL_SUFFIXES: ReadonlySet<string> = new Set([
  "inc",
  "incorporated",
  "llc",
  "llp",
  "ltd",
  "limited",
  "corp",
  "corporation",
  "co",
  "company",
  "plc",
  "gmbh",
]);

/**
 * Lowercased words with punctuation, extra whitespace, and trailing legal
 * suffixes removed. A name made only of suffixes keeps its first word.
 */
export function normalizeCompanyName(name: string): string {
  const words = name
    .normalize("NFKC")
    .toLowerCase()
    // Joined, not split, so "L.L.C." reads as "llc" and "O'Neil" as "oneil".
    .replace(/[.'’]/g, "")
    .replace(/&/g, " and ")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word !== "");

  while (words.length > 1 && LEGAL_SUFFIXES.has(words[words.length - 1])) {
    words.pop();
    // "Smith & Co" leaves a dangling "and".
    if (words.length > 1 && words[words.length - 1] === "and") words.pop();
  }

  return words.join(" ");
}
